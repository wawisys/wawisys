"use client";

import { useActionState, useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import {
  descriptionWidthPx,
  keywordIn,
  keywordInUrl,
  SEO_LIMITS,
  titleWidthPx,
  type SeoFaqItem,
  type SeoKind,
} from "@wawisys/db/seo";
import { Alert, Button, Card, Field, Input, Textarea } from "@wawisys/ui";
import { saveSeoAction, type SeoState } from "./actions";

/*
 * Eigener Titel und Meta-Beschreibung mit Längenanzeige (Zeichen und ungefähre Pixel, wie Google
 * sie abschneidet) und Vorschau des Suchergebnisses. Leer = der Shop nimmt den automatischen Text.
 */

function Meter({
  text,
  px,
  maxPx,
  minChars,
  auto,
}: {
  /** Eigenes Feld leer – gezeigt wird der automatische Text */
  auto: boolean;
  text: string;
  px: number;
  maxPx: number;
  minChars: number;
}) {
  const state = !text ? "empty" : px > maxPx ? "long" : text.length < minChars ? "short" : "ok";
  const bar = state === "long" ? "bg-danger" : state === "short" ? "bg-warning" : "bg-brand";
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div
          className={`h-full ${bar}`}
          style={{ width: `${Math.min(100, Math.round((px / maxPx) * 100))}%` }}
        />
      </div>
      <p className="text-xs text-muted">
        {text.length} Zeichen · ca. {px} von {maxPx} px
        {state === "long" ? " – Google schneidet ab" : null}
        {state === "short" ? ` – unter ${minChars} Zeichen` : null}
        {auto ? " (automatisch)" : null}
      </p>
    </div>
  );
}

/** Wo das Hauptkeyword steht – live beim Tippen */
function KeywordChecks({
  keyword,
  places,
}: {
  keyword: string;
  places: { label: string; text: string; url?: boolean }[];
}) {
  if (!keyword.trim())
    return (
      <p className="text-sm text-muted">
        Ohne Hauptkeyword prüft der Shop nicht, ob der Suchbegriff an den richtigen Stellen steht.
      </p>
    );
  return (
    <ul className="grid gap-1 text-sm sm:grid-cols-2" aria-label="Hauptkeyword-Prüfung">
      {places.map((p) => {
        const ok = p.url ? keywordInUrl(p.text, keyword) : keywordIn(p.text, keyword);
        return (
          <li key={p.label} className="flex items-center gap-2">
            {ok ? (
              <Check aria-hidden className="size-4 text-brand" />
            ) : (
              <X aria-hidden className="size-4 text-danger" />
            )}
            <span className={ok ? "" : "text-danger"}>
              {ok ? "Steht " : "Fehlt "}
              {p.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Google kürzt etwa an der Pixelgrenze; hier wortweise mit „…“ */
function cut(text: string, maxPx: number, width: (t: string) => number) {
  if (width(text) <= maxPx) return text;
  let out = "";
  for (const word of text.split(" ")) {
    const next = out ? `${out} ${word}` : word;
    if (width(`${next} …`) > maxPx) break;
    out = next;
  }
  return `${out} …`;
}

/** GEO: häufige Fragen bearbeiten – sichtbar im Shop und als FAQPage für Google und KI-Suche */
function FaqEditor({
  items,
  onChange,
}: {
  items: SeoFaqItem[];
  onChange: (v: SeoFaqItem[]) => void;
}) {
  const set = (i: number, patch: Partial<SeoFaqItem>) =>
    onChange(items.map((item, j) => (j === i ? { ...item, ...patch } : item)));
  return (
    <Card className="space-y-4" data-seo-faq>
      <div className="space-y-1">
        <h2 className="font-medium">Häufige Fragen (GEO)</h2>
        <p className="text-sm text-muted">
          Fragen, die Kunden zu dieser Seite wirklich stellen – mit kurzer, vollständiger Antwort.
          Der Shop zeigt sie unter dem Inhalt und meldet sie Google und KI-Suchmaschinen wie ChatGPT
          oder Perplexity als FAQ. Drei bis acht Fragen sind ideal, höchstens {SEO_LIMITS.faqItems}.
        </p>
      </div>
      {items.map((item, i) => (
        <div key={i} className="space-y-2 rounded-card border border-border p-3" data-faq-item>
          <Field label={`Frage ${i + 1}`} htmlFor={`faq-q-${i}`}>
            <Input
              id={`faq-q-${i}`}
              value={item.q}
              maxLength={SEO_LIMITS.faqQuestionChars}
              placeholder="z. B. Passt der Akku auch in ältere Modelle?"
              onChange={(e) => set(i, { q: e.target.value })}
            />
          </Field>
          <Field
            label={`Antwort ${i + 1}`}
            htmlFor={`faq-a-${i}`}
            hint={`${item.a.trim().length} Zeichen – gut sind ${SEO_LIMITS.faqAnswerMinChars} bis ${SEO_LIMITS.faqAnswerMaxChars}.`}
          >
            <Textarea
              id={`faq-a-${i}`}
              rows={3}
              value={item.a}
              maxLength={SEO_LIMITS.faqAnswerChars}
              onChange={(e) => set(i, { a: e.target.value })}
            />
          </Field>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onChange(items.filter((_, j) => j !== i))}
          >
            <Trash2 className="size-4" aria-hidden /> Frage {i + 1} entfernen
          </Button>
        </div>
      ))}
      {items.length < SEO_LIMITS.faqItems ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => onChange([...items, { q: "", a: "" }])}
        >
          <Plus className="size-4" aria-hidden /> Frage hinzufügen
        </Button>
      ) : null}
    </Card>
  );
}

export function SeoForm({
  kind,
  id,
  url,
  autoTitle,
  autoDescription,
  h1,
  path,
  text,
  initial,
}: {
  kind: SeoKind;
  id: string;
  /** Adresse wie in Google, z. B. salzladen.de › produkt › salz */
  url: string;
  /** Was der Shop ohne eigene Angaben zeigt */
  autoTitle: string;
  autoDescription: string;
  /** Überschrift (H1); null = Startseite (eigene Abschnitte, nicht prüfbar) */
  h1: string | null;
  /** Adresse im Shop; null = Startseite */
  path: string | null;
  /** Sichtbarer Text; null = nicht prüfbar (Kategorie, Landingpage) */
  text: string | null;
  initial: { seoTitle: string; seoDescription: string; seoKeyword: string; faq: SeoFaqItem[] };
}) {
  const [faq, setFaq] = useState<SeoFaqItem[]>(initial.faq);
  const [keyword, setKeyword] = useState(initial.seoKeyword);
  const [title, setTitle] = useState(initial.seoTitle);
  const [description, setDescription] = useState(initial.seoDescription);
  const [state, save, saving] = useActionState<SeoState, FormData>(saveSeoAction, {});
  const shownTitle = title.trim() || autoTitle;
  const shownDescription = description.trim() || autoDescription;
  const titlePx = titleWidthPx(shownTitle);
  const descriptionPx = descriptionWidthPx(shownDescription);

  return (
    <div className="space-y-4">
      <Card className="space-y-1">
        <h2 className="text-sm font-medium text-muted">Vorschau in Google</h2>
        <p className="truncate text-sm text-muted">{url}</p>
        <p className="text-lg leading-snug text-info-text">
          {cut(shownTitle, SEO_LIMITS.titleMaxPx, titleWidthPx)}
        </p>
        <p className="text-sm text-text">
          {shownDescription ? (
            cut(shownDescription, SEO_LIMITS.descriptionMaxPx, descriptionWidthPx)
          ) : (
            <span className="text-muted">
              (keine Beschreibung – Google wählt selbst einen Ausschnitt)
            </span>
          )}
        </p>
      </Card>

      <form action={save} className="space-y-4">
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="seoFaq" value={JSON.stringify(faq)} />
        <Card className="space-y-4">
          <Field
            label="Hauptkeyword"
            htmlFor="seo-keyword"
            hint="Der Suchbegriff, für den diese Seite gefunden werden soll, z. B. „Mähroboter Akku“."
          >
            <Input
              id="seo-keyword"
              name="seoKeyword"
              value={keyword}
              maxLength={SEO_LIMITS.keywordChars}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </Field>
          <KeywordChecks
            keyword={keyword}
            places={[
              { label: "im Titel", text: shownTitle },
              { label: "in der Meta-Beschreibung", text: shownDescription },
              ...(h1 !== null ? [{ label: "in der Überschrift (H1)", text: h1 }] : []),
              ...(path !== null ? [{ label: "in der Adresse", text: path, url: true }] : []),
              ...(text !== null ? [{ label: "im Text der Seite", text }] : []),
            ]}
          />
          <Field
            label="SEO-Titel"
            htmlFor="seo-title"
            hint="Leer lassen für den automatischen Titel. Wichtigstes Suchwort nach vorne."
          >
            <Input
              id="seo-title"
              name="seoTitle"
              value={title}
              maxLength={SEO_LIMITS.titleChars}
              placeholder={autoTitle}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Meter
            auto={!title.trim()}
            text={shownTitle}
            px={titlePx}
            maxPx={SEO_LIMITS.titleMaxPx}
            minChars={SEO_LIMITS.titleMinChars}
          />
          <Field
            label="Meta-Beschreibung"
            htmlFor="seo-description"
            hint="Ein, zwei Sätze, die zum Klicken einladen. Leer = automatisch."
          >
            <Textarea
              id="seo-description"
              name="seoDescription"
              rows={3}
              value={description}
              maxLength={SEO_LIMITS.descriptionChars}
              placeholder={autoDescription || "Noch keine Beschreibung"}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Meter
            auto={!description.trim()}
            text={shownDescription}
            px={descriptionPx}
            maxPx={SEO_LIMITS.descriptionMaxPx}
            minChars={SEO_LIMITS.descriptionMinChars}
          />
        </Card>
        <FaqEditor items={faq} onChange={setFaq} />
        <Button type="submit" disabled={saving}>
          {saving ? "Speichert …" : "Speichern"}
        </Button>
      </form>
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}
    </div>
  );
}
