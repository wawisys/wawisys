"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from "lucide-react";
import { pickWidth, srcSet, type StoredImage } from "@wawisys/media/srcset";
import { Alert, Badge, Card, cn, Input, buttonClass } from "@wawisys/ui";
import { deleteImageAction, reorderImagesAction, updateImageAction } from "../actions";

export interface ManagedImage extends StoredImage {
  id: string;
  alt: string;
  variantId: string | null;
}

interface Props {
  productId: string;
  images: ManagedImage[];
  variants: { id: string; label: string }[];
  maxImages: number;
}

interface UploadState {
  name: string;
  progress: number;
  error?: string;
}

/** Ein Bild per XHR hochladen – fetch kennt keinen Upload-Fortschritt. */
function upload(productId: string, file: File, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/artikel/${productId}/bilder`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status === 201) return resolve();
      let message = "Hochladen fehlgeschlagen.";
      try {
        message = (JSON.parse(xhr.responseText) as { error?: string }).error ?? message;
      } catch {}
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error("Keine Verbindung."));
    const body = new FormData();
    body.append("file", file);
    xhr.send(body);
  });
}

export function ImageManager({ productId, images, variants, maxImages }: Props) {
  const router = useRouter();
  const [order, setOrder] = useState(images);
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const dragId = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Nach router.refresh() kommen neue Props – lokale Reihenfolge daran angleichen
  // (Zustand beim Rendern anpassen statt in einem Effekt, siehe React-Doku „You might not need an effect“)
  const [seen, setSeen] = useState(images);
  if (seen !== images) {
    setSeen(images);
    setOrder(images);
  }

  const busy = uploads.some((u) => u.progress < 1 && !u.error);

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = [...files].slice(0, Math.max(0, maxImages - order.length));
    if (list.length < files.length) setError(`Höchstens ${maxImages} Bilder pro Artikel.`);
    setUploads(list.map((f) => ({ name: f.name, progress: 0 })));
    for (const [i, file] of list.entries()) {
      try {
        await upload(productId, file, (p) =>
          setUploads((u) => u.map((x, j) => (j === i ? { ...x, progress: Math.min(p, 0.95) } : x))),
        );
        setUploads((u) => u.map((x, j) => (j === i ? { ...x, progress: 1 } : x)));
        router.refresh();
      } catch (e) {
        const message = e instanceof Error ? e.message : "Fehler";
        setUploads((u) => u.map((x, j) => (j === i ? { ...x, error: message } : x)));
      }
    }
    if (input.current) input.current.value = "";
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setOrder(next);
    startTransition(() =>
      reorderImagesAction(
        productId,
        next.map((i) => i.id),
      ),
    );
  }

  function save(image: ManagedImage, patch: Partial<Pick<ManagedImage, "alt" | "variantId">>) {
    const next = { ...image, ...patch };
    setOrder((o) => o.map((i) => (i.id === image.id ? next : i)));
    startTransition(async () => {
      const ok = await updateImageAction({
        id: image.id,
        productId,
        alt: next.alt,
        variantId: next.variantId ?? "",
      });
      if (!ok) setError("Änderung am Bild konnte nicht gespeichert werden.");
    });
  }

  function remove(image: ManagedImage) {
    if (!window.confirm("Dieses Bild löschen?")) return;
    setOrder((o) => o.filter((i) => i.id !== image.id));
    startTransition(() => deleteImageAction(productId, image.id));
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-medium">Bilder ({order.length})</h2>
          <p className="text-sm text-muted">
            Das erste Bild ist das Titelbild. JPG, PNG, WebP oder AVIF, bis 10 MB.
          </p>
        </div>
        <label
          className={cn(
            buttonClass("secondary"),
            "cursor-pointer",
            (busy || order.length >= maxImages) && "pointer-events-none opacity-50",
          )}
        >
          <ImagePlus aria-hidden className="size-4" />
          Bilder hinzufügen
          <input
            ref={input}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="sr-only"
            disabled={busy || order.length >= maxImages}
            onChange={(e) => handleFiles(e.target.files)}
          />
        </label>
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {uploads.length > 0 ? (
        <ul className="space-y-1 text-sm" aria-live="polite">
          {uploads.map((u, i) => (
            <li key={i} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate">{u.name}</span>
              {u.error ? (
                <span className="text-danger">{u.error}</span>
              ) : u.progress >= 1 ? (
                <span className="text-success">fertig</span>
              ) : (
                <span className="font-mono text-muted">
                  {u.progress >= 0.95 ? "wird umgewandelt …" : `${Math.round(u.progress * 100)} %`}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {order.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {order.map((image, index) => (
            <li
              key={image.id}
              draggable
              onDragStart={() => (dragId.current = image.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const from = order.findIndex((i) => i.id === dragId.current);
                move(from, index);
                dragId.current = null;
              }}
              className="space-y-2 rounded-control border border-border p-2"
            >
              <div className="relative aspect-square overflow-hidden rounded-control bg-surface-2">
                <picture>
                  <source type="image/avif" srcSet={srcSet(image, "avif")} sizes="200px" />
                  <img
                    src={`/media/${image.basePath}-${pickWidth(image, 320)}.webp`}
                    srcSet={srcSet(image, "webp")}
                    sizes="200px"
                    alt={image.alt}
                    className="size-full object-cover"
                    loading="lazy"
                  />
                </picture>
                {index === 0 ? (
                  <Badge tone="brand" className="absolute left-2 top-2">
                    Titelbild
                  </Badge>
                ) : null}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className={buttonClass("ghost", "min-h-9 px-2")}
                  aria-label="Nach vorn"
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowLeft aria-hidden className="size-4" />
                </button>
                <button
                  type="button"
                  className={buttonClass("ghost", "min-h-9 px-2")}
                  aria-label="Nach hinten"
                  disabled={index === order.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowRight aria-hidden className="size-4" />
                </button>
                <button
                  type="button"
                  className={buttonClass("ghost", "ml-auto min-h-9 px-2 text-danger")}
                  aria-label="Bild löschen"
                  onClick={() => remove(image)}
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </div>
              <Input
                aria-label="Alt-Text"
                placeholder="Alt-Text"
                defaultValue={image.alt}
                className="min-h-9 text-sm"
                onBlur={(e) =>
                  e.target.value.trim() !== image.alt && save(image, { alt: e.target.value.trim() })
                }
              />
              {variants.length > 1 ? (
                <select
                  aria-label="Variante"
                  value={image.variantId ?? ""}
                  onChange={(e) => save(image, { variantId: e.target.value || null })}
                  className="block min-h-9 w-full rounded-control border border-border bg-surface px-2 text-sm"
                >
                  <option value="">Alle Varianten</option>
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
