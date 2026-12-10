"use client";

import { useState, useTransition } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import type { ImageValue } from "@wawisys/db/sections";
import { pickWidth } from "@wawisys/media/srcset";
import { Alert, Button } from "@wawisys/ui";
import { pickSectionImageAction, uploadSectionImageAction } from "./actions";

export interface PickableImage {
  id: string;
  label: string;
  url: string;
}

const isImage = (v: unknown): v is ImageValue =>
  !!v && typeof v === "object" && typeof (v as ImageValue).basePath === "string";

/** Bild: vorhandenes wählen (Designs, Artikel) oder neu hochladen */
export function ImageInput({
  id,
  label,
  value,
  images,
  onChange,
}: {
  id: string;
  label: string;
  value: unknown;
  images: PickableImage[];
  onChange: (value: ImageValue | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const current = isImage(value) ? value : null;

  const done = (r: { ok: true; image: ImageValue } | { ok: false; error: string }) => {
    if (r.ok) {
      onChange(r.image);
      setOpen(false);
      setError(null);
    } else setError(r.error);
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      {current ? (
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- Vorschau aus dem eigenen Speicher */}
          <img
            src={`/media/${current.basePath}-${pickWidth(current, 320)}.webp`}
            alt=""
            className="h-16 w-24 rounded-control object-cover"
          />
          <Button variant="ghost" onClick={() => onChange(null)} aria-label={`${label} entfernen`}>
            <Trash2 aria-hidden className="size-4" />
            Entfernen
          </Button>
        </div>
      ) : null}
      <Button variant="secondary" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ImagePlus aria-hidden className="size-4" />
        {current ? "Anderes Bild" : "Bild wählen"}
      </Button>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {open ? (
        <div className="space-y-3 rounded-control border border-border p-3">
          <label htmlFor={`${id}-upload`} className="block text-sm font-medium">
            Neues Bild hochladen
          </label>
          <input
            id={`${id}-upload`}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={pending}
            className="block min-h-11 w-full text-sm"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const form = new FormData();
              form.set("file", file);
              start(async () => done(await uploadSectionImageAction(form)));
            }}
          />
          {images.length > 0 ? (
            <ul className="grid grid-cols-3 gap-2">
              {images.map((image) => (
                <li key={image.id}>
                  <button
                    type="button"
                    disabled={pending}
                    title={image.label}
                    onClick={() => start(async () => done(await pickSectionImageAction(image.id)))}
                    className="block aspect-square w-full overflow-hidden rounded-control border border-border hover:border-brand"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- Vorschau aus dem eigenen Speicher */}
                    <img src={image.url} alt={image.label} className="size-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
