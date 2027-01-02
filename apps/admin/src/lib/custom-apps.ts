import { z } from "zod";
import { isAppScope, isWebhookEvent, type ApiScope, type CustomAppInput } from "@wawisys/db";

/* Eigene Apps (Sprint F1): Adressen und Eingaben, ohne Datenbank */

/** Seite, auf der eine Firma der App zustimmt (Ziel des Installationslinks) */
export const CONNECT_PATH = "/app-verbinden";
export const DEVELOPER_DOCS = "https://github.com/wawisys/wawisys/blob/main/docs/EIGENE-APPS.md";

export function installUrl(appUrl: string, clientId: string): string {
  const url = new URL(CONNECT_PATH, appUrl);
  url.searchParams.set("client_id", clientId);
  return url.toString();
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Weiterleitung nach der Zustimmung: https, zum Entwickeln auch http auf diesem Gerät */
export function validRedirectUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username || url.password || url.hash) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
}

/**
 * Seite der App in der Verwaltung (F2) und Adresse des Shop-Blocks (F3): immer https, im Betrieb lädt der Browser nichts anderes. Nie
 * die Verwaltung selbst – auf derselben Domain wäre der Rahmen nicht mehr abgeschottet.
 */
export function pageUrlProblem(
  raw: string,
  appUrl: string,
  production: boolean,
  label = "App-Seite",
): string | null {
  const url = validRedirectUrl(raw) ? new URL(raw) : null;
  if (!url || (production && url.protocol !== "https:"))
    return `${label}: Die Adresse muss mit https:// beginnen.`;
  const own = new URL(appUrl);
  if (url.origin === own.origin || (production && url.hostname === own.hostname))
    return `${label}: Die Adresse muss auf deiner eigenen Domain liegen.`;
  return null;
}

const optionalUrl = (message: string) =>
  z
    .string()
    .trim()
    .max(500)
    .transform((v) => v || null)
    .refine((v) => v === null || URL.canParse(v), message);

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Bitte einen Namen angeben, z. B. „Anbindung Kasse“.")
    .max(60, "Der Name darf höchstens 60 Zeichen haben.")
    // Steuer- und Richtungszeichen könnten auf der Zustimmungsseite etwas anderes vortäuschen
    .refine((v) => !/[\p{Cc}\p{Cf}]/u.test(v), "Der Name enthält unsichtbare Zeichen."),
  redirectUrl: z
    .string()
    .trim()
    .max(500)
    .refine(validRedirectUrl, "Die Weiterleitungs-Adresse muss mit https:// beginnen."),
  privacyUrl: optionalUrl("Die Adresse der Datenschutzerklärung ist ungültig.").refine(
    (v) => v === null || v.startsWith("https://"),
    "Die Adresse der Datenschutzerklärung muss mit https:// beginnen.",
  ),
  webhookUrl: optionalUrl("Die Webhook-Adresse ist ungültig."),
  pageUrl: optionalUrl("Die Adresse der App-Seite ist ungültig."),
  blockUrl: optionalUrl("Die Adresse des Shop-Blocks ist ungültig."),
  scopes: z.array(z.string()).max(30),
  webhookEvents: z.array(z.string()).max(50),
});

/** Formular lesen; ob Rechte und Ereignisse zusammenpassen, prüft customAppProblem */
export function readCustomApp(form: FormData): CustomAppInput | { error: string } {
  const text = (name: string) => String(form.get(name) ?? "");
  const parsed = schema.safeParse({
    name: text("name"),
    redirectUrl: text("redirectUrl"),
    privacyUrl: text("privacyUrl"),
    webhookUrl: text("webhookUrl"),
    pageUrl: text("pageUrl"),
    blockUrl: text("blockUrl"),
    scopes: form.getAll("scopes").map(String),
    webhookEvents: form.getAll("events").map(String),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  return {
    ...parsed.data,
    scopes: [...new Set(parsed.data.scopes.filter(isAppScope))] as ApiScope[],
    webhookEvents: [...new Set(parsed.data.webhookEvents.filter(isWebhookEvent))],
  };
}

const connectSchema = z.object({
  client_id: z.string().regex(/^wwc_[A-Za-z0-9_-]{10,60}$/),
  redirect_uri: z.string().max(500).optional(),
  state: z.string().max(1000).optional(),
  code_challenge: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional(),
  code_challenge_method: z.literal("S256").optional(),
  response_type: z.literal("code").optional(),
});

export type ConnectRequest = z.infer<typeof connectSchema>;

/** Anfrage des Installationslinks; null = unvollständig oder ungültig */
export function readConnectRequest(params: Record<string, unknown>): ConnectRequest | null {
  const parsed = connectSchema.safeParse(params);
  if (!parsed.success) return null;
  // PKCE nur mit S256 – ohne Angabe wäre nach RFC 7636 „plain“ gemeint
  if (parsed.data.code_challenge && !parsed.data.code_challenge_method) return null;
  return parsed.data;
}

/** Zurück zur App: Code oder Ablehnung, dazu der unveränderte state */
export function callbackUrl(
  redirectUrl: string,
  result: { code: string } | { error: "access_denied" },
  state: string | undefined,
): string {
  const url = new URL(redirectUrl);
  for (const [name, value] of Object.entries(result)) url.searchParams.set(name, value);
  if (state !== undefined) url.searchParams.set("state", state);
  return url.toString();
}
