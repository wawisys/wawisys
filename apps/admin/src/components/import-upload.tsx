"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp } from "lucide-react";
import { Alert, buttonClass, cn } from "@wawisys/ui";

/** Datei an `endpoint` hochladen; die Antwort `{ id }` führt zu `${target}/${id}` */
export function ImportUpload({
  endpoint = "/api/import",
  target = "/artikel/import",
}: {
  endpoint?: string;
  target?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.append("file", file);
    try {
      const res = await fetch(endpoint, { method: "POST", body });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? "Hochladen fehlgeschlagen.");
      router.push(`${target}/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hochladen fehlgeschlagen.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <label
        className={cn(
          buttonClass("primary"),
          "cursor-pointer",
          busy && "pointer-events-none opacity-50",
        )}
      >
        <FileUp aria-hidden className="size-4" />
        {busy ? "Wird gelesen …" : "CSV- oder Excel-Datei wählen"}
        <input
          type="file"
          accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          disabled={busy}
          onChange={(e) => upload(e.target.files?.[0])}
        />
      </label>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </div>
  );
}
