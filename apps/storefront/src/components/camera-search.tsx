"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, RotateCcw, X } from "lucide-react";
import type { SuggestResponse } from "@/lib/suggest";
import {
  barcodeCandidate,
  MAX_CANDIDATES,
  partNumberCandidates,
} from "@/lib/part-number-candidates";
import { cx } from "@/lib/cx";

/*
 * Herstellernummer per Kamera (Sprint Q9): Der Kunde hält das Handy auf das Typenschild, tippt
 * „Foto“ und wählt die erkannte Nummer. Das Bild bleibt im Browser: Standbild nur in einem
 * Canvas außerhalb der Seite, nie hochgeladen, nie gespeichert, keine Datei in der Galerie
 * (deshalb getUserMedia statt <input capture>). Nach dem Lesen wird das Canvas geleert und die
 * Kamera aus. Zum Server geht nur die gewählte Nummer – wie beim Tippen.
 *
 * Texterkennung (tesseract.js) und Barcode-Leser (zxing-wasm) liegen unter /ocr auf dem eigenen
 * Server und laden erst beim ersten Tipp auf den Kamera-Knopf.
 */

type Phase =
  | { step: "camera" }
  | { step: "reading" }
  | { step: "result"; items: { value: string; hits: number | null }[] }
  | { step: "error"; message: string };

const noSubscribe = () => () => {};
const hasCamera = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** Längste Bildseite fürs Lesen: genug für kleine Schrift, schnell auf dem Handy */
const MAX_SIDE = 1600;

interface Reader {
  recognize(image: HTMLCanvasElement): Promise<{ data: { text: string } }>;
}
interface Detector {
  detect(source: HTMLCanvasElement): Promise<{ rawValue: string }[]>;
}

let reader: Promise<Reader> | null = null;
let detector: Promise<Detector | null> | null = null;

function loadReader(): Promise<Reader> {
  reader ??= (async () => {
    const { createWorker, OEM, PSM } = await import("tesseract.js");
    const origin = window.location.origin;
    const worker = await createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: `${origin}/ocr/worker.min.js`,
      corePath: `${origin}/ocr/core`,
      langPath: `${origin}/ocr/lang`,
      workerBlobURL: false,
      gzip: true,
    });
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      // Schilder: Buchstaben, Ziffern, Trennzeichen – Beschriftungen wie „Art.-Nr.“ inklusive
      tessedit_char_whitelist:
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-./: ",
    });
    return worker;
  })().catch((error: unknown) => {
    reader = null;
    throw error;
  });
  return reader;
}

function loadDetector(): Promise<Detector | null> {
  detector ??= (async () => {
    const native = (
      globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector } }
    ).BarcodeDetector;
    if (native)
      return new native({ formats: ["code_128", "code_39", "ean_13", "qr_code", "data_matrix"] });
    const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
    prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) =>
          path.endsWith(".wasm") ? "/ocr/zxing_reader.wasm" : prefix + path,
      },
    });
    return new BarcodeDetector({
      formats: ["code_128", "code_39", "ean_13", "qr_code", "data_matrix"],
    }) as unknown as Detector;
  })().catch(() => null);
  return detector;
}

/** Wie viele Treffer bringt eine Nummer? Über die Vorschläge – dieselbe Anfrage wie beim Tippen */
async function hitsFor(action: string, value: string): Promise<number | null> {
  try {
    const response = await fetch(`${action}/vorschlaege?q=${encodeURIComponent(value)}`);
    if (!response.ok) return null;
    return ((await response.json()) as SuggestResponse).total;
  } catch {
    return null;
  }
}

export function CameraSearch({ action }: { action: string }) {
  const available = useSyncExternalStore(noSubscribe, hasCamera, () => false);
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [phase, setPhase] = useState<Phase>({ step: "camera" });

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  };

  useEffect(() => stop, []);

  async function start() {
    setPhase({ step: "camera" });
    // Schon laden, während die Kamera angeht
    void loadReader().catch(() => undefined);
    void loadDetector();
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } },
      });
      stream.current = media;
      if (video.current) {
        video.current.srcObject = media;
        await video.current.play().catch(() => undefined);
      }
    } catch {
      setPhase({
        step: "error",
        message: "Keine Kamera verfügbar oder nicht erlaubt. Du kannst die Nummer auch eintippen.",
      });
    }
  }

  function open() {
    dialog.current?.showModal();
    void start();
  }

  function close() {
    stop();
    dialog.current?.close();
  }

  async function capture() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
    // Standbild nur im Speicher: das Canvas hängt nie in der Seite
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    stop();
    setPhase({ step: "reading" });
    try {
      const [text, codes] = await Promise.all([
        loadReader()
          .then((r) => r.recognize(canvas))
          .then((r) => r.data.text),
        loadDetector().then((d) => (d ? d.detect(canvas).catch(() => []) : [])),
      ]);
      const values: string[] = [];
      const seen = new Set<string>();
      const add = (value: string | null) => {
        if (!value) return;
        const key = value.replace(/[ \-/.]/g, "").toUpperCase();
        if (seen.has(key) || values.length >= MAX_CANDIDATES) return;
        seen.add(key);
        values.push(value);
      };
      partNumberCandidates(text).forEach(add);
      codes.forEach((c) => add(barcodeCandidate(c.rawValue)));
      if (values.length === 0) {
        setPhase({ step: "result", items: [] });
        return;
      }
      const hits = await Promise.all(values.map((v) => hitsFor(action, v)));
      const items = values
        .map((value, i) => ({ value, hits: hits[i] ?? null, i }))
        // Nummern mit Treffern nach vorn, sonst Reihenfolge der Erkennung
        .sort((a, b) => Number((b.hits ?? 0) > 0) - Number((a.hits ?? 0) > 0) || a.i - b.i)
        .map(({ value, hits }) => ({ value, hits }));
      setPhase({ step: "result", items });
    } catch {
      setPhase({
        step: "error",
        message: "Die Texterkennung ließ sich nicht laden. Bitte die Nummer eintippen.",
      });
    } finally {
      // Bild verwerfen
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  if (!available) return null;

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Nummer mit der Kamera lesen"
        data-kamera-suche=""
        className="m-1 inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-button border border-border px-3 hover:bg-surface-2"
      >
        <Camera aria-hidden className="size-5" />
      </button>
      <dialog
        ref={dialog}
        onClose={stop}
        aria-labelledby="kamera-suche-titel"
        className="m-auto w-[min(100vw-2rem,32rem)] rounded-card border border-border bg-surface p-0 text-text backdrop:bg-ink/60"
      >
        <div className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 id="kamera-suche-titel" className="font-display text-lg font-semibold">
              Nummer vom Typenschild lesen
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label="Schließen"
              className="inline-flex size-11 items-center justify-center rounded-button hover:bg-surface-2"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <div
            className={cx(
              "overflow-hidden rounded-control bg-ink",
              phase.step !== "camera" && "hidden",
            )}
          >
            <video
              ref={video}
              muted
              playsInline
              aria-label="Kamerabild"
              className="aspect-[4/3] w-full object-cover"
            />
          </div>
          <p className="text-sm text-muted">
            Das Foto verlässt dein Handy nicht – nur die Nummer, die du antippst, geht in die Suche.
          </p>
          <div aria-live="polite" className="space-y-3" data-kamera-ergebnis="">
            {phase.step === "reading" ? <p>Lese Nummer …</p> : null}
            {phase.step === "error" ? <p>{phase.message}</p> : null}
            {phase.step === "result" && phase.items.length === 0 ? (
              <p>Keine Nummer erkannt – näher ran, Licht an, oder Nummer eintippen.</p>
            ) : null}
            {phase.step === "result" && phase.items.length > 0 ? (
              <>
                <p>Welche Nummer suchst du?</p>
                <ul className="flex flex-wrap gap-2">
                  {phase.items.map((item) => (
                    <li key={item.value}>
                      <a
                        href={`${action}?q=${encodeURIComponent(item.value)}`}
                        onClick={stop}
                        className="inline-flex min-h-11 flex-col justify-center rounded-button border-2 border-brand px-4 py-1 font-medium tabular-nums hover:bg-surface-2"
                      >
                        {item.value}
                        {item.hits !== null ? (
                          <span className="text-xs font-normal text-muted">
                            {item.hits === 0 ? "keine Treffer" : `${item.hits} Treffer`}
                          </span>
                        ) : null}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {phase.step === "camera" ? (
              <button
                type="button"
                onClick={() => void capture()}
                className="shop-button inline-flex min-h-12 items-center gap-2 rounded-button px-6 font-medium"
              >
                <Camera aria-hidden className="size-5" />
                Foto
              </button>
            ) : phase.step === "reading" ? null : (
              <button
                type="button"
                onClick={() => void start()}
                className="inline-flex min-h-12 items-center gap-2 rounded-button border border-border px-6 font-medium hover:bg-surface-2"
              >
                <RotateCcw aria-hidden className="size-5" />
                Nochmal
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
