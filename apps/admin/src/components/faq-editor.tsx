"use client";

import type { ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { SEO_LIMITS, type SeoFaqItem } from "@wawisys/db/seo";
import { Button, Card, Field, Input, Textarea } from "@wawisys/ui";

/**
 * GEO: häufige Fragen bearbeiten – sichtbar im Shop und als FAQPage für Google und KI-Suche.
 * Genutzt im SEO-Bereich und auf der Artikelseite.
 */
export function FaqEditor({
  items,
  onChange,
  children,
}: {
  items: SeoFaqItem[];
  onChange: (v: SeoFaqItem[]) => void;
  /** Unter den Fragen, z. B. ein eigener Speichern-Knopf */
  children?: ReactNode;
}) {
  const set = (i: number, patch: Partial<SeoFaqItem>) =>
    onChange(items.map((item, j) => (j === i ? { ...item, ...patch } : item)));
  return (
    <Card id="fragen" className="scroll-mt-20 space-y-4" data-seo-faq>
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
      {children}
    </Card>
  );
}
