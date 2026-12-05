"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createConsentRuntime,
  splitCookieList,
  type Choices,
  type ConsentRuntime,
} from "../core/runtime";
import type { ConsentMethod, PublicConsentConfig } from "../schema";

interface ConsentContextValue {
  config: PublicConsentConfig;
  /** null = noch keine Entscheidung (oder vor Hydration) */
  choices: Choices | null;
  ready: boolean;
  bannerOpen: boolean;
  centerOpen: boolean;
  has: (key: string) => boolean;
  openCenter: () => void;
  closeCenter: () => void;
  save: (choices: Choices, method: ConsentMethod) => void;
  acceptAll: () => void;
  rejectAll: () => void;
}

const ConsentContext = createContext<ConsentContextValue | null>(null);

export interface ConsentProviderProps {
  config: PublicConsentConfig;
  /** URL des Log-Endpoints, z. B. "/api/consent". null = kein Log. */
  logUrl?: string | null;
  /** Vorschau-Modus (Admin): Banner bzw. Center immer zeigen, nichts loggen. */
  preview?: "banner" | "center" | null;
  children?: ReactNode;
}

export function ConsentProvider({
  config,
  logUrl = "/api/consent",
  preview = null,
  children,
}: ConsentProviderProps) {
  const runtimeRef = useRef<ConsentRuntime | null>(null);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [ready, setReady] = useState(false);
  const [bannerOpen, setBannerOpen] = useState(false);
  const [centerOpen, setCenterOpen] = useState(false);

  const runtimeOptions = useMemo(
    () => ({
      version: config.general.version,
      cookieName: config.general.cookieName,
      cookieDays: config.general.cookieDays,
      reloadOnRevoke: config.general.reloadOnRevoke,
      logUrl: config.general.logEnabled && !preview ? logUrl : null,
      categories: config.categories.map((c) => ({
        key: c.key,
        required: c.required,
        gcm: config.gcmEnabled ? c.gcm : [],
        cookies: c.services.flatMap((s) => splitCookieList(s.cookies)),
      })),
    }),
    [config, logUrl, preview],
  );

  useEffect(() => {
    const rt = createConsentRuntime(runtimeOptions);
    runtimeRef.current = rt;
    const unsub = rt.subscribe((c) => setChoices({ ...c }));
    const stored = rt.init();
    setChoices(stored);
    const path = window.location.pathname;
    const autoShow = !config.general.noAutoShowPaths.some(
      (p) => path === p || path.startsWith(p + "/"),
    );
    setBannerOpen(preview === "banner" || (!preview && !stored && autoShow));
    setCenterOpen(preview === "center" || window.location.hash === "#cookie-einstellungen");
    setReady(true);

    // Öffnen von überall: Links mit data-consent-open oder href="#cookie-einstellungen".
    const onClick = (e: MouseEvent) => {
      const t = (e.target as Element | null)?.closest?.(
        '[data-consent-open], a[href="#cookie-einstellungen"]',
      );
      if (t) {
        e.preventDefault();
        setCenterOpen(true);
      }
    };
    document.addEventListener("click", onClick);
    return () => {
      unsub();
      document.removeEventListener("click", onClick);
    };
  }, [runtimeOptions, config.general.noAutoShowPaths, preview]);

  const save = useCallback((c: Choices, method: ConsentMethod) => {
    runtimeRef.current?.save(c, method);
    setBannerOpen(false);
    setCenterOpen(false);
  }, []);

  const value = useMemo<ConsentContextValue>(() => {
    const allOrNone = (all: boolean) => {
      const c: Choices = {};
      for (const cat of config.categories) c[cat.key] = cat.required || all;
      return c;
    };
    return {
      config,
      choices,
      ready,
      bannerOpen,
      centerOpen,
      has: (key) => {
        const cat = config.categories.find((c) => c.key === key);
        return !!cat?.required || !!choices?.[key];
      },
      openCenter: () => setCenterOpen(true),
      closeCenter: () => {
        setCenterOpen(false);
        if (!runtimeRef.current?.read()) setBannerOpen(true);
      },
      save,
      acceptAll: () => save(allOrNone(true), "accept"),
      rejectAll: () => save(allOrNone(false), "reject"),
    };
  }, [config, choices, ready, bannerOpen, centerOpen, save]);

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}

export function useConsent(): ConsentContextValue {
  const ctx = useContext(ConsentContext);
  if (!ctx) {
    throw new Error("useConsent() muss innerhalb von <ConsentProvider> verwendet werden.");
  }
  return ctx;
}
