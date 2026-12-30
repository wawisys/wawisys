"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus } from "lucide-react";
import { Alert, cn } from "@wawisys/ui";
import { uploadMediaAction } from "./actions";

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/gif";

/** Bilder hochladen: hineinziehen oder auswählen, mehrere auf einmal – eins nach dem anderen */
export function MediaUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(0);
  const [pending, start] = useTransition();

  const upload = (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) {
      setErrors(["Bitte Bilder wählen (JPG, PNG, WebP, AVIF oder GIF)."]);
      return;
    }
    setErrors([]);
    setSaved(0);
    start(async () => {
      const failed: string[] = [];
      let ok = 0;
      for (const [index, file] of images.entries()) {
        setProgress({ done: index, total: images.length });
        const form = new FormData();
        form.set("file", file);
        const result = await uploadMediaAction(form).catch(() => ({
          ok: false as const,
          error: `„${file.name}“ konnte nicht hochgeladen werden.`,
        }));
        if (result.ok) ok += 1;
        else failed.push(result.error);
      }
      setProgress(null);
      setSaved(ok);
      setErrors(failed);
      if (input.current) input.current.value = "";
      router.refresh();
    });
  };

  return (
    <div className="space-y-3">
      <label
        htmlFor="medien-upload"
        data-medien-upload=""
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!pending) upload([...e.dataTransfer.files]);
        }}
        className={cn(
          "flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed p-6 text-center text-sm",
          over ? "border-brand bg-brand-soft" : "border-border bg-surface hover:border-brand",
          pending && "pointer-events-none opacity-70",
        )}
      >
        <ImagePlus aria-hidden className="size-6 text-muted" />
        <span className="font-medium">
          {progress
            ? `Lädt hoch … ${progress.done + 1} von ${progress.total}`
            : "Bilder hierher ziehen oder tippen zum Auswählen"}
        </span>
        <span className="text-muted">Mehrere auf einmal, je Bild bis 3 MB</span>
        <input
          ref={input}
          id="medien-upload"
          type="file"
          accept={ACCEPT}
          multiple
          className="sr-only"
          disabled={pending}
          onChange={(e) => upload([...(e.target.files ?? [])])}
        />
      </label>
      {saved > 0 ? (
        <Alert tone="success">
          {saved === 1 ? "1 Bild hochgeladen." : `${saved} Bilder hochgeladen.`}
        </Alert>
      ) : null}
      {errors.length > 0 ? (
        <Alert tone="danger">
          {errors.map((e) => (
            <span key={e} className="block">
              {e}
            </span>
          ))}
        </Alert>
      ) : null}
    </div>
  );
}
