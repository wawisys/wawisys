"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, CameraOff, ScanBarcode } from "lucide-react";
import { Button, cn } from "@wawisys/ui";
import { cleanCode } from "@/lib/scan-codes";

/*
 * Scanner (Lager, Versand): ein Feld für Handscanner – sie tippen den Code und drücken Enter – und
 * die Kamera des Handys im Browser. Mit eingebautem BarcodeDetector (Chrome auf Android) direkt,
 * sonst (iPhone, Firefox) mit zxing-wasm; dessen WebAssembly liegt in public/scanner/ und wird
 * erst geladen, wenn jemand die Kamera einschaltet – nie von einem fremden Server.
 */

export interface ScanFeedback {
  tone: "ok" | "error";
  text: string;
}

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];

/** Derselbe Code vor der Kamera zählt erst nach dieser Pause wieder */
const SAME_CODE_MS = 1500;
const SCAN_EVERY_MS = 150;

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

const noSubscribe = () => () => {};

async function createDetector(): Promise<Detector> {
  const native = (
    globalThis as {
      BarcodeDetector?: {
        new (o: { formats: string[] }): Detector;
        getSupportedFormats(): Promise<string[]>;
      };
    }
  ).BarcodeDetector;
  if (native) {
    const supported = await native.getSupportedFormats().catch(() => [] as string[]);
    if (supported.includes("ean_13"))
      return new native({ formats: FORMATS.filter((f) => supported.includes(f)) });
  }
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith(".wasm") ? "/scanner/zxing_reader.wasm" : prefix + path,
    },
  });
  return new BarcodeDetector({ formats: FORMATS as never });
}

/** Kurzer Ton: hoch für „passt“, tief für „passt nicht“ – plus Vibration auf dem Handy */
function signal(tone: ScanFeedback["tone"]) {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = tone === "ok" ? 1200 : 220;
      gain.gain.value = 0.08;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + (tone === "ok" ? 0.08 : 0.3));
      osc.onended = () => void ctx.close();
    }
  } catch {
    // ohne Ton geht es auch
  }
  navigator.vibrate?.(tone === "ok" ? 40 : [80, 60, 80]);
}

export function Scanner({
  onScan,
  label = "Code scannen",
  placeholder = "Barcode scannen oder SKU eintippen",
  autoFocus = true,
}: {
  /** Gibt zurück, was der Scan bewirkt hat – das steht dann unter dem Feld */
  onScan: (code: string) => ScanFeedback | Promise<ScanFeedback>;
  label?: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  // Scans laufen nacheinander: Ein Handscanner liefert schneller, als der Server antwortet
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [camera, setCamera] = useState(false);
  const [starting, setStarting] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  // Erst nach dem Laden der Seite nimmt das Feld Codes an (vorher schickte Enter das Formular ab)
  const ready = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

  const handle = useCallback(
    (raw: string) => {
      const code = cleanCode(raw);
      if (!code) return queue.current;
      queue.current = queue.current.then(async () => {
        let result: ScanFeedback;
        try {
          result = await onScan(code);
        } catch {
          result = { tone: "error", text: "Das hat nicht geklappt. Bitte noch einmal." };
        }
        setFeedback(result);
        signal(result.tone);
      });
      return queue.current;
    },
    [onScan],
  );

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCamera(false);
  }, []);

  // Kamera: Bild für Bild nach Codes suchen, solange sie läuft
  useEffect(() => {
    if (!camera) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      let detector: Detector;
      try {
        detector = await createDetector();
      } catch {
        setFeedback({ tone: "error", text: "Der Kamera-Scanner ließ sich nicht laden." });
        stop();
        return;
      }
      const tick = async () => {
        if (cancelled) return;
        const el = video.current;
        if (el && el.readyState >= 2) {
          try {
            const [hit] = await detector.detect(el);
            const now = Date.now();
            if (
              hit?.rawValue &&
              (hit.rawValue !== last.current.code || now - last.current.at > SAME_CODE_MS)
            ) {
              last.current = { code: hit.rawValue, at: now };
              await handle(hit.rawValue);
            } else if (hit?.rawValue) last.current.at = now;
          } catch {
            // ein Bild ohne Erfolg – weiter mit dem nächsten
          }
        }
        timer = setTimeout(tick, SCAN_EVERY_MS);
      };
      void tick();
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [camera, handle, stop]);

  useEffect(() => stop, [stop]);

  const start = async () => {
    setStarting(true);
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      stream.current = media;
      setCamera(true);
      // Das Video-Element erscheint erst mit camera=true
      requestAnimationFrame(() => {
        if (video.current) {
          video.current.srcObject = media;
          void video.current.play().catch(() => {});
        }
      });
    } catch {
      setFeedback({
        tone: "error",
        text: "Kein Zugriff auf die Kamera. Bitte im Browser erlauben – oder einen Handscanner nutzen.",
      });
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-3" data-scanner={ready ? "bereit" : ""}>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const value = input.current?.value ?? "";
          if (input.current) input.current.value = "";
          void handle(value);
        }}
      >
        <label htmlFor="scanner-code" className="sr-only">
          {label}
        </label>
        <div className="relative min-w-0 flex-1">
          <ScanBarcode
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted"
          />
          <input
            ref={input}
            id="scanner-code"
            name="code"
            autoFocus={autoFocus}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder={placeholder}
            className="min-h-12 w-full rounded-control border border-border bg-surface pl-10 pr-3 font-mono"
          />
        </div>
        <Button type="submit" variant="secondary" disabled={!ready}>
          Übernehmen
        </Button>
        {camera ? (
          <Button type="button" variant="secondary" onClick={stop}>
            <CameraOff aria-hidden className="size-4" />
            Kamera aus
          </Button>
        ) : (
          <Button type="button" variant="secondary" onClick={start} disabled={starting}>
            <Camera aria-hidden className="size-4" />
            {starting ? "Startet …" : "Kamera"}
          </Button>
        )}
      </form>
      {camera ? (
        <div className="relative overflow-hidden rounded-card bg-ink">
          <video
            ref={video}
            muted
            playsInline
            className="aspect-[4/3] w-full object-cover sm:aspect-video"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-danger/80"
          />
        </div>
      ) : null}
      <p
        aria-live="polite"
        data-scan-feedback={feedback?.tone ?? ""}
        className={cn(
          "min-h-6 text-sm font-medium",
          feedback?.tone === "ok" && "text-success",
          feedback?.tone === "error" && "text-danger",
        )}
      >
        {feedback?.text ?? ""}
      </p>
    </div>
  );
}
