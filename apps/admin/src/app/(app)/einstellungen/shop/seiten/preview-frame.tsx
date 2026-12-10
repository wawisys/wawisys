"use client";

import { useEffect, useRef, useState } from "react";
import { Monitor, Smartphone } from "lucide-react";

type Device = "desktop" | "handy";
const PHONE_WIDTH = 390;

/**
 * Shop mit dem Entwurf im iframe (Editor-Modus der Storefront). Nachrichten nur vom Origin des
 * Shops; nach jedem Speichern lädt der Shop neu (refreshKey), beim Wählen im Baum markiert er
 * den Abschnitt (highlight).
 */
export function PreviewFrame({
  url,
  refreshKey,
  highlight,
  onSelect,
}: {
  url: string;
  refreshKey: number;
  highlight: string | null;
  onSelect: (id: string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [device, setDevice] = useState<Device>("desktop");
  const origin = new URL(url).origin;

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: unknown; id?: unknown };
      if (data?.type === "wws:select" && typeof data.id === "string") onSelect(data.id);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [origin, onSelect]);

  useEffect(() => {
    if (refreshKey > 0) frame.current?.contentWindow?.postMessage({ type: "wws:refresh" }, origin);
  }, [refreshKey, origin]);

  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ type: "wws:highlight", id: highlight }, origin);
  }, [highlight, origin]);

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex justify-end gap-1" role="group" aria-label="Ansicht">
        {(
          [
            ["desktop", "Desktop", Monitor],
            ["handy", "Handy", Smartphone],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setDevice(key)}
            aria-pressed={device === key}
            aria-label={label}
            className="grid size-11 place-items-center rounded-control text-muted hover:bg-bg aria-pressed:bg-bg aria-pressed:text-text"
          >
            <Icon aria-hidden className="size-5" />
          </button>
        ))}
      </div>
      <div className="flex flex-1 justify-center overflow-hidden rounded-card border border-border bg-bg">
        <iframe
          ref={frame}
          src={url}
          title="Vorschau des Entwurfs"
          className="h-full min-h-[70vh] bg-surface"
          style={{ width: device === "handy" ? PHONE_WIDTH : "100%" }}
        />
      </div>
    </div>
  );
}
