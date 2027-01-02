"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@wawisys/ui";
import { bridgePath, frameHeight, readBridgeRequest, type BridgeRequest } from "@/lib/app-bridge";
import { appSessionAction } from "./actions";

type Toast = { message: string; tone: "success" | "danger" | "info" };

/**
 * iFrame der App mit der Gegenstelle der Brücke. Die App läuft auf ihrer eigenen Domain und
 * abgeschottet: Sie kann die Verwaltung weder lesen noch wegleiten. Antworten gehen nur an die
 * hinterlegte Domain, auch wenn das Fenster inzwischen etwas anderes zeigt.
 */
export function AppFrame({
  installationId,
  name,
  url,
}: {
  installationId: string;
  name: string;
  url: string;
}) {
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    const origin = new URL(url).origin;
    async function answer(request: BridgeRequest): Promise<unknown> {
      switch (request.type) {
        case "token": {
          const token = await appSessionAction(installationId);
          if (!token) throw new Error("not_allowed");
          return token;
        }
        case "navigate": {
          const path = bridgePath(request.path);
          if (!path) throw new Error("invalid_path");
          router.push(path);
          return null;
        }
        case "toast":
          setToast({ message: request.message, tone: request.tone });
          return null;
        case "confirm":
          return window.confirm(`${name}: ${request.message}`);
        case "resize":
          setHeight(frameHeight(request.height));
          return null;
      }
    }
    async function onMessage(event: MessageEvent) {
      const target = frame.current?.contentWindow;
      if (!target || event.source !== target || event.origin !== origin) return;
      const request = readBridgeRequest(event.data);
      if (!request) return;
      const reply = { wawisys: 1, id: request.id };
      try {
        target.postMessage({ ...reply, ok: true, result: await answer(request) }, origin);
      } catch (error) {
        const code = error instanceof Error ? error.message : "failed";
        target.postMessage(
          { ...reply, ok: false, error: /^[a-z_]+$/.test(code) ? code : "failed" },
          origin,
        );
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [installationId, name, router, url]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div className="space-y-3">
      <div aria-live="polite">
        {toast ? (
          <Alert tone={toast.tone} className="break-words">
            {name}: {toast.message}
          </Alert>
        ) : null}
      </div>
      <iframe
        ref={frame}
        src={url}
        title={name}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
        referrerPolicy="origin"
        className="block h-[70dvh] w-full rounded-card border border-border bg-surface"
        style={height ? { height } : undefined}
      />
    </div>
  );
}
