"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Film, ImagePlus, Link2, Play, Trash2 } from "lucide-react";
import { mergeGallery, type ProductVideoKind } from "@wawisys/db/catalog";
import { pickWidth, srcSet, type StoredImage } from "@wawisys/media/srcset";
import { Alert, Badge, Card, cn, Input, buttonClass } from "@wawisys/ui";
import {
  addVideoLinkAction,
  deleteImageAction,
  deleteVideoAction,
  reorderMediaAction,
  updateImageAction,
  updateVideoAction,
} from "../actions";

export interface ManagedImage extends StoredImage {
  id: string;
  alt: string;
  variantId: string | null;
  position: number;
}

/** Video der Galerie (Sprint Q10): YouTube/Vimeo-ID oder eigene Datei */
export interface ManagedVideo {
  id: string;
  kind: ProductVideoKind;
  externalId: string | null;
  path: string | null;
  title: string;
  position: number;
}

type Entry = { type: "image"; item: ManagedImage } | { type: "video"; item: ManagedVideo };

interface Props {
  productId: string;
  images: ManagedImage[];
  videos: ManagedVideo[];
  variants: { id: string; label: string }[];
  maxImages: number;
  maxVideos: number;
}

const VIDEO_TYPES = "video/mp4,video/webm";
const MAX_VIDEO_MB = 50;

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

/** Eigenes Video per XHR hochladen (PUT, Datei als Körper – wird auf die Platte gestreamt). */
function uploadVideo(
  productId: string,
  file: File,
  onProgress: (p: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/artikel/${productId}/videos`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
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
    xhr.send(file);
  });
}

const entryKey = (e: Entry) => e.item.id;

/** Vorschau eines Videos in der Liste: Vorschaubild vom eigenen Server bzw. das Video selbst */
function VideoThumb({ video }: { video: ManagedVideo }) {
  const [broken, setBroken] = useState(false);
  if (video.kind === "file" && video.path)
    return (
      <video
        src={`/media/${video.path}#t=0.1`}
        preload="metadata"
        muted
        playsInline
        className="size-full object-cover"
        aria-label={video.title || "Video"}
      />
    );
  return broken ? (
    <span className="flex size-full items-center justify-center text-muted">
      <Film aria-hidden className="size-8" />
    </span>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- Vorschaubild aus /media/_video
    <img
      src={`/media/_video/${video.kind}/${video.externalId}`}
      alt={video.title || "Video"}
      className="size-full object-cover"
      loading="lazy"
      onError={() => setBroken(true)}
    />
  );
}

export function ImageManager({ productId, images, videos, variants, maxImages, maxVideos }: Props) {
  const router = useRouter();
  const [order, setOrder] = useState<Entry[]>(() => mergeGallery(images, videos));
  const [link, setLink] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const videoInput = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const dragId = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Nach router.refresh() kommen neue Props – lokale Reihenfolge daran angleichen
  // (Zustand beim Rendern anpassen statt in einem Effekt, siehe React-Doku „You might not need an effect“)
  const [seen, setSeen] = useState({ images, videos });
  if (seen.images !== images || seen.videos !== videos) {
    setSeen({ images, videos });
    setOrder(mergeGallery(images, videos));
  }

  const busy = uploads.some((u) => u.progress < 1 && !u.error);
  const imageCount = order.filter((e) => e.type === "image").length;
  const videoCount = order.length - imageCount;

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = [...files].slice(0, Math.max(0, maxImages - imageCount));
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

  async function handleVideo(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setError(null);
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setError(`Das Video darf höchstens ${MAX_VIDEO_MB} MB groß sein.`);
      if (videoInput.current) videoInput.current.value = "";
      return;
    }
    setUploads([{ name: file.name, progress: 0 }]);
    try {
      await uploadVideo(productId, file, (p) =>
        setUploads([{ name: file.name, progress: Math.min(p, 0.95) }]),
      );
      setUploads([{ name: file.name, progress: 1 }]);
      router.refresh();
    } catch (e) {
      setUploads([
        { name: file.name, progress: 0, error: e instanceof Error ? e.message : "Fehler" },
      ]);
    }
    if (videoInput.current) videoInput.current.value = "";
  }

  async function addLink() {
    setError(null);
    setLinkBusy(true);
    const message = await addVideoLinkAction(productId, link);
    setLinkBusy(false);
    if (message) return setError(message);
    setLink("");
    router.refresh();
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    // Das Titelbild bleibt ein Bild (wie auf dem Server)
    const firstImage = next.findIndex((e) => e.type === "image");
    if (firstImage > 0) next.unshift(...next.splice(firstImage, 1));
    setOrder(next);
    startTransition(() =>
      reorderMediaAction(
        productId,
        next.map((e) => e.item.id),
      ),
    );
  }

  function save(image: ManagedImage, patch: Partial<Pick<ManagedImage, "alt" | "variantId">>) {
    const next = { ...image, ...patch };
    setOrder((o) =>
      o.map((e) =>
        e.type === "image" && e.item.id === image.id ? { type: "image", item: next } : e,
      ),
    );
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
    setOrder((o) => o.filter((e) => e.item.id !== image.id));
    startTransition(() => deleteImageAction(productId, image.id));
  }

  function saveVideo(video: ManagedVideo, title: string) {
    setOrder((o) =>
      o.map((e) =>
        e.type === "video" && e.item.id === video.id
          ? { type: "video", item: { ...video, title } }
          : e,
      ),
    );
    startTransition(async () => {
      if (!(await updateVideoAction(productId, video.id, title)))
        setError("Änderung am Video konnte nicht gespeichert werden.");
    });
  }

  function removeVideo(video: ManagedVideo) {
    if (!window.confirm("Dieses Video löschen?")) return;
    setOrder((o) => o.filter((e) => e.item.id !== video.id));
    startTransition(() => deleteVideoAction(productId, video.id));
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-medium">
            Bilder ({imageCount}){videoCount > 0 ? ` und Videos (${videoCount})` : ""}
          </h2>
          <p className="text-sm text-muted">
            Das erste Bild ist das Titelbild. JPG, PNG, WebP oder AVIF, bis 10 MB. Videos als
            YouTube-/Vimeo-Link oder MP4/WebM bis {MAX_VIDEO_MB} MB, frei sortierbar.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label
            className={cn(
              buttonClass("secondary"),
              "cursor-pointer",
              (busy || imageCount >= maxImages) && "pointer-events-none opacity-50",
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
              disabled={busy || imageCount >= maxImages}
              onChange={(e) => handleFiles(e.target.files)}
            />
          </label>
          <label
            data-video-upload
            className={cn(
              buttonClass("secondary"),
              "cursor-pointer",
              (busy || videoCount >= maxVideos) && "pointer-events-none opacity-50",
            )}
          >
            <Film aria-hidden className="size-4" />
            Video hochladen
            <input
              ref={videoInput}
              type="file"
              accept={VIDEO_TYPES}
              className="sr-only"
              disabled={busy || videoCount >= maxVideos}
              onChange={(e) => handleVideo(e.target.files)}
            />
          </label>
        </div>
      </div>

      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void addLink();
        }}
      >
        <Input
          aria-label="YouTube- oder Vimeo-Link"
          placeholder="YouTube- oder Vimeo-Link, z. B. https://youtu.be/…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          className="sm:flex-1"
          disabled={videoCount >= maxVideos}
        />
        <button
          type="submit"
          className={buttonClass("secondary")}
          disabled={linkBusy || link.trim() === "" || videoCount >= maxVideos}
        >
          <Link2 aria-hidden className="size-4" />
          Video verlinken
        </button>
      </form>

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
          {order.map((entry, index) => {
            const controls = (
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
                  aria-label={entry.type === "image" ? "Bild löschen" : "Video löschen"}
                  onClick={() =>
                    entry.type === "image" ? remove(entry.item) : removeVideo(entry.item)
                  }
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </div>
            );
            return (
              <li
                key={entryKey(entry)}
                draggable
                data-galerie={entry.type}
                onDragStart={() => (dragId.current = entry.item.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  const from = order.findIndex((e) => e.item.id === dragId.current);
                  move(from, index);
                  dragId.current = null;
                }}
                className="space-y-2 rounded-control border border-border p-2"
              >
                {entry.type === "image" ? (
                  <>
                    <div className="relative aspect-square overflow-hidden rounded-control bg-surface-2">
                      <picture>
                        <source
                          type="image/avif"
                          srcSet={srcSet(entry.item, "avif")}
                          sizes="200px"
                        />
                        <img
                          src={`/media/${entry.item.basePath}-${pickWidth(entry.item, 320)}.webp`}
                          srcSet={srcSet(entry.item, "webp")}
                          sizes="200px"
                          alt={entry.item.alt}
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
                    {controls}
                    <Input
                      aria-label="Alt-Text"
                      placeholder="Alt-Text"
                      defaultValue={entry.item.alt}
                      className="min-h-9 text-sm"
                      onBlur={(e) =>
                        e.target.value.trim() !== entry.item.alt &&
                        save(entry.item, { alt: e.target.value.trim() })
                      }
                    />
                    {variants.length > 1 ? (
                      <select
                        aria-label="Variante"
                        value={entry.item.variantId ?? ""}
                        onChange={(e) => save(entry.item, { variantId: e.target.value || null })}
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
                  </>
                ) : (
                  <>
                    <div className="relative aspect-square overflow-hidden rounded-control bg-surface-2">
                      <VideoThumb video={entry.item} />
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="flex size-10 items-center justify-center rounded-full bg-text/70 text-surface">
                          <Play aria-hidden className="size-5" />
                        </span>
                      </span>
                      <Badge className="absolute left-2 top-2">
                        {entry.item.kind === "youtube"
                          ? "YouTube"
                          : entry.item.kind === "vimeo"
                            ? "Vimeo"
                            : "Video"}
                      </Badge>
                    </div>
                    {controls}
                    <Input
                      aria-label="Beschreibung des Videos"
                      placeholder="Beschreibung"
                      defaultValue={entry.item.title}
                      className="min-h-9 text-sm"
                      onBlur={(e) =>
                        e.target.value.trim() !== entry.item.title &&
                        saveVideo(entry.item, e.target.value.trim())
                      }
                    />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}
