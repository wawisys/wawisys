"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button, Field, Input } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { deleteFileAction } from "./file-actions";

/*
 * Downloads am Artikel (S8 Schritt 3). Ohne Datum gehört die Datei zum Artikel (jeder Kauf bekommt
 * sie), mit Datum ist sie eine Ausgabe für Abonnenten. Hochgeladen wird per PUT an ./dateien.
 */

export interface FileRow {
  id: string;
  name: string;
  fileName: string;
  size: number;
  releasedAt: string | null;
}

const MAX = 200 * 1024 * 1024;

function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
}

export function FilesSection({
  productId,
  files,
  mayWrite,
}: {
  productId: string;
  files: FileRow[];
  mayWrite: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [, startTransition] = useTransition();

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) return setError("Bitte eine Datei wählen.");
    if (file.size > MAX) return setError("Die Datei darf höchstens 200 MB groß sein.");
    const name = String(data.get("name") ?? "").trim() || file.name.replace(/\.[^.]+$/, "");
    setError(null);
    setUploading(true);
    try {
      const response = await fetch(`/artikel/${productId}/dateien`, {
        method: "PUT",
        body: file,
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          "x-name": encodeURIComponent(name),
          "x-file-name": encodeURIComponent(file.name),
          "x-released": encodeURIComponent(String(data.get("released") ?? "")),
        },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Hochladen fehlgeschlagen.");
        return;
      }
      form.reset();
      startTransition(() => router.refresh());
    } catch {
      setError("Hochladen fehlgeschlagen. Bitte prüfe die Verbindung.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Käufer laden diese Dateien nach der Zahlung über ihre Bestellseite und unter „Mein Abo“.
        Ohne Datum gehört die Datei zum Artikel und jeder Kauf bekommt sie. Mit Datum ist sie eine
        Ausgabe: Ein Einzelkauf bekommt die beim Kauf aktuelle, Abonnenten jede, die in ihre
        bezahlte Zeit fällt – auch nach einer Kündigung bleibt sie abrufbar.
      </p>
      {files.length > 0 ? (
        <ul className="divide-y divide-border rounded-card border border-border">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
            >
              <span className="min-w-0">
                <span className="block font-medium">{f.name}</span>
                <span className="block text-xs text-muted">
                  {[
                    f.releasedAt ? `Ausgabe ab ${f.releasedAt}` : "gehört zum Artikel",
                    f.fileName,
                    size(f.size),
                  ].join(" · ")}
                </span>
              </span>
              {mayWrite ? (
                <form action={deleteFileAction}>
                  <input type="hidden" name="fileId" value={f.id} />
                  <input type="hidden" name="productId" value={productId} />
                  <ConfirmButton
                    variant="ghost"
                    className="text-danger"
                    question={`„${f.name}“ löschen? Wer sie gekauft hat, kann sie dann nicht mehr laden.`}
                  >
                    Löschen
                  </ConfirmButton>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm">Noch keine Dateien.</p>
      )}
      {mayWrite ? (
        <form onSubmit={upload} className="space-y-3">
          <Field label="Datei (höchstens 200 MB)" htmlFor="file-upload">
            <input
              id="file-upload"
              name="file"
              type="file"
              required
              className="block min-h-11 w-full text-sm"
            />
          </Field>
          <Field label="Name (optional)" htmlFor="file-name">
            <Input
              id="file-name"
              name="name"
              maxLength={120}
              placeholder="z. B. Ausgabe November"
            />
          </Field>
          <Field label="Ausgabe ab (optional)" htmlFor="file-released">
            <Input id="file-released" name="released" type="date" />
          </Field>
          {error ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="secondary" disabled={uploading}>
            {uploading ? "Lädt hoch …" : "Datei hochladen"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
