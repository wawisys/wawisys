"use client";

import { useActionState, useEffect, useState } from "react";
import { Alert, Button } from "@wawisys/ui";
import type { FormState } from "../../(auth)/actions";
import {
  bulkReviewsAction,
  decideReportAction,
  moderateReviewAction,
  replyReviewAction,
  saveReviewSettingsAction,
} from "./actions";

/** Sachliche Gründe zum Verbergen (UWG: nie wegen der Sterne) */
export const HIDE_REASONS = [
  "Beleidigung oder Hassrede",
  "Werbung oder Spam",
  "Persönliche Daten",
  "Kein Bezug zum Artikel",
  "Gefälscht oder nicht echt",
  "Rechtsverletzung",
  "Auf Wunsch der Person gelöscht",
] as const;

export function ReviewSettingsForm({
  settings,
  codes,
}: {
  settings: {
    enabled: boolean;
    whoCanReview: string;
    publish: string;
    requestsEnabled: boolean;
    requestDelayDays: number;
    reminderDays: number | null;
    thanksCodeId: string | null;
    thanksScope: string;
    notifyMerchant: boolean;
  };
  /** Rabattcodes für das Dankeschön (P2) */
  codes: { id: string; code: string; label: string }[];
}) {
  const [requests, setRequests] = useState(settings.requestsEnabled);
  const [reminder, setReminder] = useState(settings.reminderDays !== null);
  const [state, action, pending] = useActionState<FormState, FormData>(
    saveReviewSettingsAction,
    {},
  );
  const select =
    "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";
  return (
    <form action={action} className="space-y-4">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={settings.enabled}
          className="size-5 accent-brand"
        />
        Bewertungen im Shop zeigen und annehmen
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Wer darf bewerten?</span>
          <select name="whoCanReview" defaultValue={settings.whoCanReview} className={select}>
            <option value="buyers">Nur Käufer des Artikels</option>
            <option value="everyone">Alle mit bestätigter E-Mail</option>
          </select>
          <span className="block text-xs text-muted">
            Käufer erkennt wawisys an der E-Mail-Adresse einer bezahlten Bestellung.
          </span>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Veröffentlichen</span>
          <select name="publish" defaultValue={settings.publish} className={select}>
            <option value="instant">Sofort nach der Bestätigung</option>
            <option value="review">Erst nach meiner Prüfung</option>
          </select>
          <span className="block text-xs text-muted">
            Gilt für alle Sterne gleich. Auffällige Texte (Schimpfwörter, Links) prüfst du immer.
          </span>
        </label>
      </div>
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="notifyMerchant"
          defaultChecked={settings.notifyMerchant}
          className="mt-0.5 size-5 shrink-0 accent-brand"
        />
        <span>
          <span className="font-medium">Mich auf neue Bewertungen hinweisen</span>
          <span className="block text-xs text-muted">
            Bewertungen mit 1 bis 3 Sternen sofort per Mail, alle anderen gesammelt um 18 Uhr.
          </span>
        </span>
      </label>
      <fieldset className="space-y-3 border-t border-border pt-4">
        <legend className="sr-only">Bitte um Bewertung per Mail</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            name="requestsEnabled"
            checked={requests}
            onChange={(e) => setRequests(e.target.checked)}
            className="size-5 accent-brand"
          />
          Nach dem Versand per Mail um eine Bewertung bitten
        </label>
        <p className="text-xs text-muted">
          Nur Kunden, die in der Kasse das Häkchen „Ich möchte nach der Lieferung per E-Mail um eine
          Bewertung gebeten werden“ gesetzt haben. Jede Mail hat einen Abmeldelink.
        </p>
        {requests ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium">Tage nach dem Versand</span>
              <input
                name="requestDelayDays"
                inputMode="numeric"
                defaultValue={settings.requestDelayDays}
                className={select}
              />
              <span className="block text-xs text-muted">
                Digitale Artikel und Mitgliedschaften: nach der Zahlung.
              </span>
            </label>
            <div className="space-y-1">
              <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                <input
                  type="checkbox"
                  name="reminder"
                  checked={reminder}
                  onChange={(e) => setReminder(e.target.checked)}
                  className="size-5 accent-brand"
                />
                Einmal erinnern
              </label>
              {reminder ? (
                <label className="block space-y-1">
                  <span className="text-sm">nach so vielen Tagen</span>
                  <input
                    name="reminderDays"
                    inputMode="numeric"
                    defaultValue={settings.reminderDays ?? 7}
                    className={select}
                  />
                </label>
              ) : null}
            </div>
            <label className="block space-y-1">
              <span className="text-sm font-medium">Dankeschön-Rabattcode</span>
              <select
                name="thanksCodeId"
                defaultValue={settings.thanksCodeId ?? ""}
                className={select}
              >
                <option value="">Keiner</option>
                {codes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} ({c.label})
                  </option>
                ))}
              </select>
              <span className="block text-xs text-muted">
                Wird nach der Bewertung gezeigt – für jede Sternezahl. Solche Bewertungen tragen
                „Mit Dankeschön bewertet“.
              </span>
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">Dankeschön für</span>
              <select name="thanksScope" defaultValue={settings.thanksScope} className={select}>
                <option value="photo">Bewertungen mit Foto</option>
                <option value="all">Jede Bewertung</option>
              </select>
            </label>
          </div>
        ) : (
          <>
            <input type="hidden" name="requestDelayDays" value={settings.requestDelayDays} />
            {settings.reminderDays !== null ? (
              <>
                <input type="hidden" name="reminder" value="on" />
                <input type="hidden" name="reminderDays" value={settings.reminderDays} />
              </>
            ) : null}
            <input type="hidden" name="thanksCodeId" value={settings.thanksCodeId ?? ""} />
            <input type="hidden" name="thanksScope" value={settings.thanksScope} />
          </>
        )}
      </fieldset>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Speichern
      </Button>
    </form>
  );
}

/** Link für Beileger im Paket: öffnet auf der Produktseite gleich das Formular */
export function InsertLink({
  shopUrl,
  products,
}: {
  shopUrl: string;
  products: { slug: string; title: string }[];
}) {
  const [slug, setSlug] = useState(products[0]?.slug ?? "");
  const [copied, setCopied] = useState(false);
  const url = `${shopUrl}/produkt/${slug}#bewertung-schreiben`;
  const [qr, setQr] = useState<{ url: string; svg: string } | null>(null);
  // QR-Code im Browser erzeugen; die Bibliothek wird erst hier geladen
  useEffect(() => {
    let current = true;
    void import("qrcode").then((QRCode) =>
      QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((svg) => {
        if (current) setQr({ url, svg });
      }),
    );
    return () => {
      current = false;
    };
  }, [url]);
  const qrSrc =
    qr && qr.url === url ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}` : null;
  if (products.length === 0) return null;
  return (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="text-sm font-medium">Artikel</span>
        <select
          value={slug}
          onChange={(e) => {
            setSlug(e.target.value);
            setCopied(false);
          }}
          className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
        >
          {products.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.title}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-control bg-surface-2 px-3 py-2 text-xs">
          {url}
        </code>
        <Button
          variant="primary"
          onClick={async () => {
            await navigator.clipboard.writeText(url).catch(() => {});
            setCopied(true);
          }}
        >
          {copied ? "Kopiert" : "Kopieren"}
        </Button>
      </div>
      {qrSrc ? (
        <div className="flex flex-wrap items-end gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- erzeugtes SVG */}
          <img
            src={qrSrc}
            alt={`QR-Code für ${url}`}
            width={160}
            height={160}
            className="rounded-control border border-border bg-surface"
          />
          <a
            href={qrSrc}
            download={`bewertung-${slug}.svg`}
            className="inline-flex min-h-11 items-center rounded-control bg-brand px-4 text-sm font-medium text-brand-contrast"
          >
            QR-Code herunterladen (SVG)
          </a>
        </div>
      ) : null}
    </div>
  );
}

export function ModerateButtons({ id, status }: { id: string; status: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(moderateReviewAction, {});
  const [hiding, setHiding] = useState(false);
  return (
    <div className="space-y-2">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        {status !== "published" ? (
          <form action={action}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value="published" />
            <Button type="submit" disabled={pending}>
              Veröffentlichen
            </Button>
          </form>
        ) : null}
        {status !== "hidden" && !hiding ? (
          <Button variant="secondary" onClick={() => setHiding(true)}>
            Verbergen …
          </Button>
        ) : null}
      </div>
      {hiding ? (
        <form action={action} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="status" value="hidden" />
          <label className="block min-w-0 flex-1 space-y-1">
            <span className="text-sm font-medium">Grund</span>
            <select
              name="reason"
              required
              defaultValue=""
              className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
            >
              <option value="" disabled>
                Bitte wählen
              </option>
              {HIDE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="secondary" disabled={pending}>
            Verbergen
          </Button>
          <Button variant="secondary" onClick={() => setHiding(false)}>
            Abbrechen
          </Button>
        </form>
      ) : null}
    </div>
  );
}

const field =
  "block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

/** Öffentliche Antwort unter der Bewertung – neu schreiben, ändern oder entfernen */
export function ReplyForm({ id, reply }: { id: string; reply: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(replyReviewAction, {});
  // Offen ab dem Klick, bis ein Speichern ohne Fehler zurückkommt
  const [openedWith, setOpenedWith] = useState<FormState | null>(null);
  const open = openedWith !== null && (state === openedWith || Boolean(state.error));
  if (!open)
    return (
      <div className="space-y-2">
        {state.notice && openedWith ? <Alert tone="success">{state.notice}</Alert> : null}
        <Button variant="primary" onClick={() => setOpenedWith(state)}>
          {reply ? "Antwort bearbeiten" : "Öffentlich antworten"}
        </Button>
      </div>
    );
  return (
    <form action={action} className="space-y-2">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <input type="hidden" name="id" value={id} />
      <label className="block space-y-1">
        <span className="text-sm font-medium">Antwort (im Shop sichtbar)</span>
        <textarea
          name="reply"
          rows={4}
          maxLength={2000}
          defaultValue={reply ?? ""}
          className="block w-full rounded-control border border-border bg-surface px-3 py-2 text-base sm:text-sm"
        />
        <span className="block text-xs text-muted">
          Sachlich und freundlich – leer speichern entfernt die Antwort.
        </span>
      </label>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="notify"
          defaultChecked={!reply}
          className="size-5 accent-brand"
        />
        Per Mail benachrichtigen
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          Antwort speichern
        </Button>
        <Button variant="secondary" onClick={() => setOpenedWith(null)}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}

/** Auswahlfeld je Bewertung – gehört zum Formular der Massenaktionen (id „auswahl“) */
export function SelectReview({ id, label }: { id: string; label: string }) {
  return (
    <label className="inline-flex min-h-11 min-w-11 items-center justify-center">
      <input
        type="checkbox"
        name="ids"
        value={id}
        form="auswahl"
        aria-label={label}
        className="review-select size-5 accent-brand"
      />
    </label>
  );
}

/** Massenaktionen über die ausgewählten Bewertungen */
export function BulkActions({ tags }: { tags: string[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(bulkReviewsAction, {});
  const [kind, setKind] = useState("");
  const selectAll = (checked: boolean) => {
    for (const box of document.querySelectorAll<HTMLInputElement>("input.review-select"))
      box.checked = checked;
  };
  return (
    <form
      id="auswahl"
      action={action}
      onSubmit={(e) => {
        if (kind === "delete" && !confirm("Ausgewählte Bewertungen samt Fotos endgültig löschen?"))
          e.preventDefault();
      }}
      className="space-y-2"
    >
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.notice ? <Alert tone="success">{state.notice}</Alert> : null}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            onChange={(e) => selectAll(e.target.checked)}
            className="size-5 accent-brand"
          />
          Alle auswählen
        </label>
        <label className="block min-w-40 flex-1 space-y-1">
          <span className="text-sm font-medium">Mit Auswahl</span>
          <select
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className={field}
          >
            <option value="">Aktion wählen</option>
            <option value="publish">Veröffentlichen</option>
            <option value="hide">Verbergen …</option>
            <option value="addTag">Schlagwort hinzufügen …</option>
            {tags.length > 0 ? <option value="removeTag">Schlagwort entfernen …</option> : null}
            <option value="delete">Löschen</option>
          </select>
        </label>
        {kind === "hide" ? (
          <label className="block min-w-40 flex-1 space-y-1">
            <span className="text-sm font-medium">Grund</span>
            <select name="reason" required defaultValue="" className={field}>
              <option value="" disabled>
                Bitte wählen
              </option>
              {HIDE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {kind === "addTag" ? (
          <label className="block min-w-40 flex-1 space-y-1">
            <span className="text-sm font-medium">Schlagwort</span>
            <input
              name="tag"
              required
              maxLength={30}
              list="schlagworte"
              placeholder="z. B. Größe"
              className={field}
            />
            <datalist id="schlagworte">
              {tags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>
        ) : null}
        {kind === "removeTag" ? (
          <label className="block min-w-40 flex-1 space-y-1">
            <span className="text-sm font-medium">Schlagwort</span>
            <select name="removeTag" required defaultValue="" className={field}>
              <option value="" disabled>
                Bitte wählen
              </option>
              {tags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Button
          type="submit"
          variant={kind === "delete" ? "danger" : "primary"}
          disabled={pending || !kind}
        >
          Ausführen
        </Button>
      </div>
    </form>
  );
}

/** Entscheidung über die Meldungen einer Bewertung: bleibt (mit Begründung) oder verbergen */
export function ReportDecision({ reviewId }: { reviewId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(decideReportAction, {});
  const [choice, setChoice] = useState<"keep" | "hide">("keep");
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <input type="hidden" name="reviewId" value={reviewId} />
      <fieldset className="flex flex-wrap gap-x-5">
        <legend className="sr-only">Entscheidung</legend>
        {(
          [
            ["keep", "Bleibt sichtbar"],
            ["hide", "Verbergen"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="radio"
              name="action"
              value={value}
              checked={choice === value}
              onChange={() => setChoice(value)}
              className="size-5 accent-brand"
            />
            {label}
          </label>
        ))}
      </fieldset>
      {choice === "keep" ? (
        <label className="block space-y-1">
          <span className="text-sm font-medium">Begründung</span>
          <textarea
            name="note"
            rows={2}
            maxLength={500}
            required
            placeholder="z. B. Die Bewertung ist eine sachliche Meinung zum Artikel."
            className="block w-full rounded-control border border-border bg-surface px-3 py-2 text-base sm:text-sm"
          />
        </label>
      ) : (
        <label className="block space-y-1">
          <span className="text-sm font-medium">Grund</span>
          <select name="reason" required defaultValue="" className={field}>
            <option value="" disabled>
              Bitte wählen
            </option>
            {HIDE_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="text-xs text-muted">
        Wer gemeldet und eine E-Mail angegeben hat, bekommt die Entscheidung mit Begründung.
      </p>
      <Button type="submit" disabled={pending}>
        Entscheiden
      </Button>
    </form>
  );
}
