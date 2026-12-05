/**
 * Framework-unabhängige Consent-Runtime für den Browser.
 * Cookie lesen/schreiben, Google Consent Mode, Meta-Consent,
 * blockierte Skripte aktivieren, Widerruf, Protokollierung.
 */
import type { ConsentMethod } from "../schema";

export type Choices = Record<string, boolean>;

export interface RuntimeCategory {
  key: string;
  required: boolean;
  gcm: readonly string[];
  /** Cookie-Namen, `*` als Platzhalter am Ende (z. B. `_ga_*`). */
  cookies: readonly string[];
}

export interface RuntimeOptions {
  version: number;
  cookieName: string;
  cookieDays: number;
  categories: RuntimeCategory[];
  logUrl?: string | null;
  reloadOnRevoke?: boolean;
}

export interface StoredConsent {
  v: number;
  id: string;
  t: number;
  c: Choices;
}

type Listener = (choices: Choices, info: { update: boolean }) => void;

interface GtagWindow extends Window {
  gtag?: (...args: unknown[]) => void;
  fbq?: (...args: unknown[]) => void;
  oaiq?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
}

export function splitCookieList(list: string): string[] {
  return list
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function uuid(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Berechnet die Google-Consent-Mode-Signale aus einer Auswahl. */
export function gcmState(
  categories: RuntimeCategory[],
  choices: Choices,
): Record<string, "granted" | "denied"> {
  const out: Record<string, "granted" | "denied"> = {};
  for (const cat of categories) {
    const on = cat.required || !!choices[cat.key];
    for (const sig of cat.gcm) {
      if (on) {
        out[sig] = "granted";
      } else if (out[sig] !== "granted") {
        out[sig] = "denied";
      }
    }
  }
  return out;
}

export function createConsentRuntime(opts: RuntimeOptions) {
  const listeners = new Set<Listener>();
  const win = window as GtagWindow;

  function read(): StoredConsent | null {
    const m = document.cookie.match(new RegExp("(?:^|; )" + opts.cookieName + "=([^;]*)"));
    if (!m || m[1] === undefined) {
      return null;
    }
    try {
      const c = JSON.parse(decodeURIComponent(m[1])) as StoredConsent;
      if (!c || c.v !== opts.version || typeof c.c !== "object" || c.c === null) {
        return null;
      }
      return c;
    } catch {
      return null;
    }
  }

  function write(obj: StoredConsent) {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie =
      `${opts.cookieName}=${encodeURIComponent(JSON.stringify(obj))}` +
      `; Max-Age=${opts.cookieDays * 86400}; Path=/; SameSite=Lax${secure}`;
  }

  function deleteCookie(name: string) {
    const host = location.hostname;
    const parts = host.split(".");
    const domains = ["", host, "." + host];
    for (let i = 1; i < parts.length - 1; i++) {
      domains.push("." + parts.slice(i).join("."));
    }
    for (const d of domains) {
      document.cookie = `${name}=; Max-Age=0; Path=/${d ? "; Domain=" + d : ""}`;
    }
  }

  function removeCookiesFor(cat: RuntimeCategory) {
    const existing = document.cookie.split(";").map((c) => (c.split("=")[0] ?? "").trim());
    for (const pattern of cat.cookies) {
      if (pattern === opts.cookieName) continue;
      if (pattern.includes("*")) {
        const prefix = pattern.replace(/\*.*$/, "");
        existing.filter((n) => n.startsWith(prefix)).forEach(deleteCookie);
      } else if (existing.includes(pattern)) {
        deleteCookie(pattern);
      }
    }
  }

  function defaultChoices(all: boolean): Choices {
    const c: Choices = {};
    for (const cat of opts.categories) {
      c[cat.key] = cat.required ? true : all;
    }
    return c;
  }

  function current(): Choices | null {
    const c = read();
    if (!c) return null;
    const out = defaultChoices(false);
    for (const cat of opts.categories) {
      if (!cat.required) out[cat.key] = !!c.c[cat.key];
    }
    return out;
  }

  function has(key: string): boolean {
    const cat = opts.categories.find((x) => x.key === key);
    if (cat?.required) return true;
    return !!current()?.[key];
  }

  function applyGcm(choices: Choices) {
    if (typeof win.gtag === "function") {
      win.gtag("consent", "update", gcmState(opts.categories, choices));
    }
  }

  /** OpenAI-Pixel (App „ChatGPT Ads“): beim Widerruf stoppen – entfernt __oppref und __obref */
  function applyOpenAi(choices: Choices) {
    if (typeof win.oaiq !== "function") return;
    // Kategorie steht am blockierten Skript-Tag (ConsentScript id="wws-openai-pixel")
    const cat = document.getElementById("wws-openai-pixel")?.getAttribute("data-consent-category");
    if (!cat) return;
    try {
      win.oaiq("consent", has(cat) || !!choices[cat]);
    } catch {
      /* ignorieren */
    }
  }

  function applyMeta(choices: Choices) {
    if (typeof win.fbq !== "function") return;
    const granted = opts.categories.some(
      (cat) => cat.gcm.includes("ad_storage") && choices[cat.key],
    );
    try {
      win.fbq("consent", granted ? "grant" : "revoke");
    } catch {
      /* ignorieren */
    }
  }

  /** Aktiviert `<script type="text/plain" data-consent-category>` in Dokument-Reihenfolge. */
  function activateScripts(choices: Choices): Promise<void> {
    const nodes = Array.from(
      document.querySelectorAll<HTMLScriptElement>(
        'script[type="text/plain"][data-consent-category]',
      ),
    ).filter((n) => {
      const cat = n.getAttribute("data-consent-category") ?? "";
      return !n.hasAttribute("data-consent-done") && (has(cat) || !!choices[cat]);
    });

    return new Promise((resolve) => {
      const next = () => {
        const old = nodes.shift();
        if (!old) {
          resolve();
          return;
        }
        old.setAttribute("data-consent-done", "");
        const s = document.createElement("script");
        for (const a of Array.from(old.attributes)) {
          if (a.name === "type" || a.name.startsWith("data-consent-")) continue;
          s.setAttribute(a.name, a.value);
        }
        const t = old.getAttribute("data-consent-type");
        if (t) s.type = t;
        if (old.src) {
          s.async = false;
          s.onload = next;
          s.onerror = next;
          old.after(s);
        } else {
          s.text = old.text;
          old.after(s);
          next();
        }
      };
      next();
    });
  }

  function apply(choices: Choices, update: boolean) {
    applyGcm(choices);
    applyMeta(choices);
    applyOpenAi(choices);
    void activateScripts(choices);
    win.dataLayer = win.dataLayer || [];
    win.dataLayer.push({ event: update ? "consent_update" : "consent_ready", consent: choices });
    for (const l of listeners) l(choices, { update });
    try {
      document.dispatchEvent(
        new CustomEvent("wws-consent:change", { detail: { consent: choices, update } }),
      );
    } catch {
      /* alte Browser */
    }
  }

  function log(obj: StoredConsent, method: ConsentMethod) {
    if (!opts.logUrl || typeof fetch !== "function") return;
    fetch(opts.logUrl, {
      method: "POST",
      keepalive: true,
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: obj.id, c: obj.c, method, path: location.pathname }),
    }).catch(() => undefined);
  }

  /** Speichert eine Auswahl. Gibt zurück, ob die Seite neu geladen wird. */
  function save(choices: Choices, method: ConsentMethod): { reloading: boolean } {
    const prev = read();
    const normalized = defaultChoices(false);
    for (const cat of opts.categories) {
      normalized[cat.key] = cat.required || !!choices[cat.key];
    }
    const obj: StoredConsent = {
      v: opts.version,
      id: prev?.id ?? uuid(),
      t: Date.now(),
      c: normalized,
    };
    write(obj);
    log(obj, method);

    const revoked = prev
      ? opts.categories.filter((cat) => !cat.required && prev.c[cat.key] && !normalized[cat.key])
      : [];
    revoked.forEach(removeCookiesFor);
    apply(normalized, true);

    const reloading = revoked.length > 0 && opts.reloadOnRevoke !== false;
    if (reloading) {
      setTimeout(() => location.reload(), 150);
    }
    return { reloading };
  }

  /** Beim Laden aufrufen: wendet gespeicherte Auswahl bzw. "alles abgelehnt" an. */
  function init(): Choices | null {
    const c = current();
    apply(c ?? defaultChoices(false), false);
    return c;
  }

  return {
    read,
    current,
    has,
    init,
    save,
    defaultChoices,
    activateScripts,
    subscribe(fn: Listener) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    reset() {
      deleteCookie(opts.cookieName);
    },
  };
}

export type ConsentRuntime = ReturnType<typeof createConsentRuntime>;
