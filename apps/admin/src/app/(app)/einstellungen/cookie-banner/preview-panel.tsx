"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toPublicConfig, type ConsentConfig } from "@wawisys/consent";
import { Card } from "@wawisys/ui";

/*
 * Live-Vorschau des Banners (K2): iframe auf /vorschau/cookie-banner mit eigener Fensterbreite
 * (Handy 390 px, Desktop 1280 px, verkleinert auf die Breite des Kastens). Die Einstellungen aus
 * dem Formular gehen ungespeichert per postMessage hinein.
 */

const SIZES = { mobil: { w: 390, h: 720 }, desktop: { w: 1280, h: 760 } } as const;
type Size = keyof typeof SIZES;
type Mode = "banner" | "center";

export function PreviewPanel({ config, shopName }: { config: ConsentConfig; shopName: string }) {
  const [size, setSize] = useState<Size>("mobil");
  const [mode, setMode] = useState<Mode>("banner");
  const [width, setWidth] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  const send = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      { type: "wws-consent-preview", config: toPublicConfig(config), mode, shopName },
      window.location.origin,
    );
  }, [config, mode, shopName]);

  // Bei jeder Änderung neu schicken; die Vorschau meldet sich nach dem Laden selbst
  useEffect(() => send(), [send]);
  useEffect(() => {
    const onReady = (event: MessageEvent) => {
      if (
        event.origin === window.location.origin &&
        event.data?.type === "wws-consent-preview-ready"
      )
        send();
    };
    window.addEventListener("message", onReady);
    return () => window.removeEventListener("message", onReady);
  }, [send]);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const frame = SIZES[size];
  const scale = width > 0 ? Math.min(1, width / frame.w) : 1;
  const toggle = <T extends string>(value: T, current: T, set: (v: T) => void, label: string) => (
    <button
      type="button"
      onClick={() => set(value)}
      aria-pressed={current === value}
      className={`min-h-11 rounded-control border px-3 text-sm ${
        current === value ? "border-brand bg-brand text-brand-contrast" : "border-border"
      }`}
    >
      {label}
    </button>
  );

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Vorschau</h2>
        <div className="flex flex-wrap gap-2">
          {toggle<Size>("mobil", size, setSize, "Handy")}
          {toggle<Size>("desktop", size, setSize, "Desktop")}
          {toggle<Mode>("banner", mode, setMode, "Banner")}
          {toggle<Mode>("center", mode, setMode, "Einstellungen")}
        </div>
      </div>
      <p className="text-sm text-muted">
        Zeigt deine Änderungen sofort – gespeichert ist erst nach „Speichern“.
      </p>
      <div ref={boxRef} className="w-full">
        <div
          className="mx-auto overflow-hidden rounded-card border border-border"
          style={{ width: frame.w * scale, height: frame.h * scale }}
        >
          <iframe
            ref={frameRef}
            src="/vorschau/cookie-banner"
            title="Vorschau des Cookie-Banners"
            onLoad={send}
            style={{
              width: frame.w,
              height: frame.h,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
              border: 0,
            }}
          />
        </div>
      </div>
    </Card>
  );
}
