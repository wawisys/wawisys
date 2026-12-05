"use client";

import { useEffect, useState } from "react";
import type { PublicConsentConfig } from "@wawisys/consent";
import { ConsentProvider, ConsentUI } from "@wawisys/consent/react";
import "@wawisys/consent/styles.css";

/** Nachricht des Formulars an die Vorschau */
export interface PreviewMessage {
  type: "wws-consent-preview";
  config: PublicConsentConfig;
  mode: "banner" | "center";
  shopName: string;
}

export function BannerPreview() {
  const [message, setMessage] = useState<PreviewMessage | null>(null);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Nur vom Admin selbst (das Formular im übergeordneten Fenster)
      if (event.origin !== window.location.origin) return;
      const data = event.data as PreviewMessage | null;
      if (data?.type === "wws-consent-preview") setMessage(data);
    };
    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: "wws-consent-preview-ready" }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  return (
    <div className="min-h-dvh bg-bg p-6 text-muted">
      <p className="text-sm">So sieht der Banner in deinem Shop aus.</p>
      {message ? (
        <ConsentProvider
          // Neu aufbauen, wenn zwischen Banner und Einstellungen gewechselt wird
          key={message.mode}
          config={message.config}
          logUrl={null}
          preview={message.mode}
        >
          <ConsentUI shopName={message.shopName} />
        </ConsentProvider>
      ) : null}
    </div>
  );
}
