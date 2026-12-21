"use client";

import { useEffect, useRef, useState } from "react";
import { Monitor, Smartphone } from "lucide-react";

type Device = "desktop" | "handy";
const PHONE_WIDTH = 390;
/** Desktop-Ansicht: Der Shop rendert so breit wie auf einem Laptop und wird passend verkleinert */
const DESKTOP_WIDTH = 1280;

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
  const box = useRef<HTMLDivElement>(null);
  const [device, setDevice] = useState<Device>("desktop");
  const [size, setSize] = useState({ width: 0, height: 0 });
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

  // Platz der Vorschau messen: Daraus ergibt sich der Maßstab der Desktop-Ansicht
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Der Shop rendert in voller Gerätebreite und wird, wenn der Platz nicht reicht, verkleinert –
  // so zeigt „Desktop“ wirklich das Desktop-Layout und nicht die Handy-Ansicht
  const width = device === "desktop" ? DESKTOP_WIDTH : PHONE_WIDTH;
  const scale = size.width > 0 ? Math.min(1, size.width / width) : 1;
  const frameStyle = {
    width,
    height: size.height / scale,
    left: Math.max(0, (size.width - width * scale) / 2),
    transform: `scale(${scale})`,
    transformOrigin: "top left",
  };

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
            className="grid size-11 place-items-center rounded-control text-muted hover:bg-bg aria-pressed:bg-brand-soft aria-pressed:text-brand-text"
          >
            <Icon aria-hidden className="size-5" />
          </button>
        ))}
      </div>
      <div
        ref={box}
        className="relative min-h-[70vh] flex-1 overflow-hidden rounded-card border border-border bg-bg"
      >
        <iframe
          ref={frame}
          src={url}
          title="Vorschau des Entwurfs"
          className="absolute top-0 bg-surface"
          style={frameStyle}
        />
      </div>
    </div>
  );
}
