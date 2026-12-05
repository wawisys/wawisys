import { lookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { isIP } from "node:net";
import { env } from "./env";
import { isBlockedIp } from "./webhooks/url-check";

/*
 * fetch für Adressen, die Nutzer angeben (Webhook-Ziele, Shop-Adressen beim Umzug, Produktbilder).
 * Die Sperre interner Ziele sitzt in der DNS-Auflösung des Verbindungsaufbaus selbst: Eine
 * Prüfung vorab und ein zweites Auflösen beim Abruf ließe DNS-Rebinding durch (erst öffentliche,
 * dann interne IP). Nur https, keine Zugangsdaten in der URL, Weiterleitungen folgt sie nie
 * („error“ wirft, sonst kommt die 3xx-Antwort zurück), Antwort höchstens MAX_BYTES.
 * Lokal und in Tests gilt das normale fetch, damit Nachbauten auf localhost erreichbar sind.
 */

export class SafeFetchError extends Error {}

const MAX_BYTES = 25 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 30_000;

type Lookup = (
  hostname: string,
  options: { all?: boolean },
  callback: (error: Error | null, address: string | LookupAddress[], family?: number) => void,
) => void;

/** Löst auf und lässt nur öffentliche Adressen zu – Node ruft das bei jedem neuen Socket auf */
const checkedLookup: Lookup = (hostname, options, callback) => {
  lookup(hostname, { all: true }, (error, addresses) => {
    if (error) return callback(error, []);
    if (addresses.length === 0 || addresses.some((a) => isBlockedIp(a.address))) {
      return callback(new SafeFetchError("Interne Adressen sind nicht erlaubt."), []);
    }
    if (options.all) return callback(null, addresses);
    const first = addresses[0]!;
    callback(null, first.address, first.family);
  });
};

function bodyOf(body: RequestInit["body"], headers: Headers): string | Uint8Array | undefined {
  if (body == null) return undefined;
  if (typeof body === "string" || body instanceof Uint8Array) return body;
  if (body instanceof URLSearchParams) {
    if (!headers.has("content-type"))
      headers.set("content-type", "application/x-www-form-urlencoded;charset=UTF-8");
    return body.toString();
  }
  throw new SafeFetchError("Dieser Anfrage-Inhalt wird nicht unterstützt.");
}

export async function strictFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input);
  if (url.protocol !== "https:") throw new SafeFetchError("Nur https-Adressen sind erlaubt.");
  if (url.username || url.password)
    throw new SafeFetchError("Zugangsdaten in der Adresse sind nicht erlaubt.");
  // Bei einer IP in der URL fragt Node keinen DNS – dann hier prüfen
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isBlockedIp(host))
    throw new SafeFetchError("Interne Adressen sind nicht erlaubt.");

  const headers = new Headers(init.headers);
  const body = bodyOf(init.body, headers);
  const signal = init.signal ?? AbortSignal.timeout(DEFAULT_TIMEOUT_MS);
  signal.throwIfAborted();

  return new Promise<Response>((resolve, reject) => {
    const req = request(
      url,
      {
        method: init.method ?? "GET",
        headers: Object.fromEntries(headers),
        lookup: checkedLookup as never,
        signal,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && init.redirect === "error") {
          res.destroy();
          return reject(new SafeFetchError("Weiterleitungen sind nicht erlaubt."));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            res.destroy();
            reject(new SafeFetchError("Antwort zu groß."));
          } else chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () => {
          const responseHeaders = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            for (const v of Array.isArray(value) ? value : value == null ? [] : [value])
              responseHeaders.append(name, v);
          }
          const empty = status === 204 || status === 304 || init.method === "HEAD";
          resolve(
            new Response(empty ? null : Buffer.concat(chunks), {
              status,
              statusText: res.statusMessage,
              headers: responseHeaders,
            }),
          );
        });
      },
    );
    req.on("error", (error) => reject(signal.aborted ? (signal.reason ?? error) : error));
    req.end(body);
  });
}

/** Im Betrieb strictFetch, lokal und in Tests das normale fetch */
export const safeFetch: typeof fetch =
  env.NODE_ENV === "production" ? (strictFetch as typeof fetch) : fetch;
