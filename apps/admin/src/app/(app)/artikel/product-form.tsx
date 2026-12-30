"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  BRAND_MAX,
  combinations,
  formatUnitPrice,
  MAX_OPTIONS,
  SEARCH_KEYWORDS_MAX,
  normalizeOptions,
  parsePrice,
  parseVariantContent,
  suggestSku,
  TAX_RATES,
  variantKey,
  variantLabel,
  type OptionValues,
} from "@wawisys/db/catalog";
import { PRODUCT_SLUG_MAX, slugify } from "@wawisys/db/slug";
import { Alert, Button, Card, Field, Input, Textarea, cn } from "@wawisys/ui";
import { saveProductAction, type ProductFormState } from "./actions";

export interface ProductFormValues {
  id?: string;
  title: string;
  /** Adresse im Shop; leer = aus dem Titel */
  slug: string;
  description: string;
  /** Marke des Herstellers; leer = keine Angabe */
  brand: string;
  /** Herstellernummern und Gerätemodelle, je Zeile eine */
  partNumbers: string;
  fitsModels: string;
  /** Weitere Suchwörter für die Shopsuche */
  searchKeywords: string;
  categoryId: string;
  active: boolean;
  options: { name: string; values: string[] }[];
  variants: VariantRow[];
}

export interface VariantRow {
  id?: string;
  optionValues: OptionValues;
  sku: string;
  ean: string;
  /** Preis als Text, wie eingegeben („19,99“) */
  price: string;
  taxRate: number;
  /** Versandgewicht in Gramm als Text, leer = Standardgewicht */
  weight: string;
  /** Inhalt für den Grundpreis als Text („250 g“), leer = keiner */
  content: string;
}

/** Grundpreis zur Eingabe („14,95 € / 1 kg“), null solange Preis oder Inhalt fehlen */
function unitPriceHint(row: VariantRow): string | null {
  const price = parsePrice(row.price);
  const content = parseVariantContent(row.content);
  if (price === null || !content || content === "invalid") return null;
  return `Grundpreis ${formatUnitPrice(price, content)}`;
}

interface Props {
  initial: ProductFormValues;
  categories: { id: string; name: string }[];
  smallBusiness: boolean;
}

/** Optionsgruppe im Formular: Werte als kommagetrennter Text, damit Tippen nicht springt. */
interface OptionDraft {
  name: string;
  values: string;
}

const splitValues = (text: string) =>
  text
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

export function ProductForm({ initial, categories, smallBusiness }: Props) {
  const [state, action, pending] = useActionState<ProductFormState, FormData>(
    saveProductAction,
    {},
  );
  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  const [description, setDescription] = useState(initial.description);
  const [brand, setBrand] = useState(initial.brand);
  const [partNumbers, setPartNumbers] = useState(initial.partNumbers);
  const [fitsModels, setFitsModels] = useState(initial.fitsModels);
  const [searchKeywords, setSearchKeywords] = useState(initial.searchKeywords);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [active, setActive] = useState(initial.active);
  const [drafts, setDrafts] = useState<OptionDraft[]>(
    initial.options.map((o) => ({ name: o.name, values: o.values.join(", ") })),
  );
  // Zeilen je Kombination (Schlüssel variantKey). Bleiben erhalten, wenn Optionen sich ändern.
  const [rows, setRows] = useState<Map<string, VariantRow>>(() => {
    const options = normalizeOptions(initial.options);
    return new Map(initial.variants.map((v) => [variantKey(v.optionValues, options), v]));
  });
  const [skuBase, setSkuBase] = useState("");
  const [bulkPrice, setBulkPrice] = useState("");
  const errors = state.errors ?? {};
  const defaultTax = smallBusiness ? 0 : 19;

  const options = useMemo(
    () => normalizeOptions(drafts.map((d) => ({ name: d.name, values: splitValues(d.values) }))),
    [drafts],
  );
  const combos = useMemo(() => combinations(options), [options]);

  // Abgewählte Kombinationen („M / Rot“ gibt es nicht). Beim Bearbeiten: alle, für die es noch
  // keine Variante gibt – neu hinzukommende Werte erzeugen dagegen sofort Zeilen.
  const [removed, setRemoved] = useState<Set<string>>(() => {
    const initialOptions = normalizeOptions(initial.options);
    if (!initial.id || initialOptions.length === 0) return new Set();
    const present = new Set(
      initial.variants.map((v) => variantKey(v.optionValues, initialOptions)),
    );
    return new Set(
      combinations(initialOptions)
        .map((c) => variantKey(c, initialOptions))
        .filter((k) => !present.has(k)),
    );
  });
  const activeCombos = combos.filter((c) => !removed.has(variantKey(c, options)));
  const removedCombos = combos.filter((c) => removed.has(variantKey(c, options)));
  const toggleCombo = (combo: OptionValues, remove: boolean) =>
    setRemoved((prev) => {
      const next = new Set(prev);
      const key = variantKey(combo, options);
      if (remove) next.add(key);
      else next.delete(key);
      return next;
    });

  // Sichtbare Varianten: für jede angebotene Kombination die vorhandene Zeile oder eine neue
  const variants: VariantRow[] = activeCombos.map((combo) => {
    const existing = rows.get(variantKey(combo, options));
    return (
      existing ?? {
        optionValues: combo,
        sku: "",
        ean: "",
        price: "",
        taxRate: defaultTax,
        weight: "",
        content: "",
      }
    );
  });

  const updateRow = (index: number, patch: Partial<VariantRow>) => {
    const current = variants[index]!;
    const next = { ...current, ...patch, optionValues: current.optionValues };
    setRows((prev) => new Map(prev).set(variantKey(current.optionValues, options), next));
  };

  const applyToAll = (patch: (row: VariantRow) => Partial<VariantRow>) => {
    setRows((prev) => {
      const map = new Map(prev);
      for (const row of variants) {
        map.set(variantKey(row.optionValues, options), { ...row, ...patch(row) });
      }
      return map;
    });
  };

  const payload = JSON.stringify({
    id: initial.id,
    title,
    slug,
    description,
    brand,
    partNumbers,
    fitsModels,
    searchKeywords,
    categoryId,
    active,
    options,
    variants: variants.map((v) => ({
      id: v.id,
      optionValues: v.optionValues,
      sku: v.sku,
      ean: v.ean,
      price: v.price,
      taxRate: v.taxRate,
      weight: v.weight,
      content: v.content,
    })),
  });

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="payload" value={payload} />
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}

      <Card className="space-y-4">
        <Field label="Titel" htmlFor="title" error={errors.title}>
          <Input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-invalid={Boolean(errors.title)}
            required
          />
        </Field>
        <Field
          label="Adresse im Shop (optional)"
          htmlFor="slug"
          error={errors.slug}
          hint={
            initial.id
              ? "Ändert sich die Adresse, leitet die alte automatisch weiter."
              : "Leer = aus dem Titel."
          }
        >
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted">/produkt/</span>
            <Input
              id="slug"
              value={slug}
              maxLength={PRODUCT_SLUG_MAX}
              placeholder={initial.id ? initial.slug : slugify(title, PRODUCT_SLUG_MAX)}
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => setSlug(e.target.value)}
              aria-invalid={Boolean(errors.slug)}
            />
          </div>
        </Field>
        <Field label="Beschreibung" htmlFor="description" error={errors.description}>
          <Textarea
            id="description"
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <Field
          label="Marke"
          htmlFor="brand"
          error={errors.brand}
          hint="Freiwillig: Marke des Herstellers. Steht in den Produktdaten für Google."
        >
          <Input
            id="brand"
            value={brand}
            maxLength={BRAND_MAX}
            onChange={(e) => setBrand(e.target.value)}
            aria-invalid={Boolean(errors.brand)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Herstellernummern"
            htmlFor="partNumbers"
            error={errors.partNumbers}
            hint="Je Zeile eine Nummer, auch OE- und Vergleichsnummern. Steht auf der Produktseite und ist im Shop suchbar."
          >
            <Textarea
              id="partNumbers"
              rows={3}
              value={partNumbers}
              spellCheck={false}
              onChange={(e) => setPartNumbers(e.target.value)}
              aria-invalid={Boolean(errors.partNumbers)}
            />
          </Field>
          <Field
            label="Passt zu Modellen"
            htmlFor="fitsModels"
            error={errors.fitsModels}
            hint="Je Zeile ein Gerät oder eine Typnummer vom Typenschild. Sichtbar und suchbar."
          >
            <Textarea
              id="fitsModels"
              rows={3}
              value={fitsModels}
              spellCheck={false}
              onChange={(e) => setFitsModels(e.target.value)}
              aria-invalid={Boolean(errors.fitsModels)}
            />
          </Field>
        </div>
        <Field
          label="Suchwörter"
          htmlFor="searchKeywords"
          error={errors.searchKeywords}
          hint="Andere Wörter, nach denen Kunden suchen, z. B. „Batterie“ beim Akku. Nur für die Suche im Shop, nicht sichtbar."
        >
          <Input
            id="searchKeywords"
            value={searchKeywords}
            maxLength={SEARCH_KEYWORDS_MAX}
            onChange={(e) => setSearchKeywords(e.target.value)}
            aria-invalid={Boolean(errors.searchKeywords)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kategorie" htmlFor="categoryId">
            <select
              id="categoryId"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
            >
              <option value="">Ohne Kategorie</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <label className="flex min-h-11 items-center gap-3 self-end text-sm">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="size-5 accent-brand"
            />
            <span>
              <span className="font-medium">Aktiv</span>
              <span className="block text-muted">Inaktive Artikel erscheinen nicht im Shop.</span>
            </span>
          </label>
        </div>
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="font-medium">Optionen</h2>
          <p className="text-sm text-muted">
            Zum Beispiel Größe und Farbe. Aus allen Werten entstehen die Varianten.
          </p>
        </div>
        {errors.options ? <Alert tone="danger">{errors.options}</Alert> : null}
        {drafts.map((draft, i) => (
          <div key={i} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
            <Field label="Name" htmlFor={`option-${i}-name`}>
              <Input
                id={`option-${i}-name`}
                value={draft.name}
                placeholder="Größe"
                onChange={(e) =>
                  setDrafts((d) => d.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
                }
              />
            </Field>
            <Field label="Werte, durch Komma getrennt" htmlFor={`option-${i}-values`}>
              <Input
                id={`option-${i}-values`}
                value={draft.values}
                placeholder="S, M, L"
                onChange={(e) =>
                  setDrafts((d) =>
                    d.map((x, j) => (j === i ? { ...x, values: e.target.value } : x)),
                  )
                }
              />
            </Field>
            <Button
              variant="ghost"
              aria-label={`Option ${draft.name || i + 1} entfernen`}
              onClick={() => setDrafts((d) => d.filter((_, j) => j !== i))}
            >
              <Trash2 aria-hidden className="size-4" />
            </Button>
          </div>
        ))}
        {drafts.length < MAX_OPTIONS ? (
          <Button
            variant="secondary"
            onClick={() => setDrafts((d) => [...d, { name: "", values: "" }])}
          >
            <Plus aria-hidden className="size-4" />
            Option hinzufügen
          </Button>
        ) : null}
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-medium">
              {variants.length === 1 && options.length === 0
                ? "Preis und Artikelnummer"
                : `Varianten (${variants.length})`}
            </h2>
            {smallBusiness ? (
              <p className="text-sm text-muted">Kleinunternehmer: Preise ohne Umsatzsteuer.</p>
            ) : null}
          </div>
        </div>

        {variants.length > 1 ? (
          <div className="grid gap-3 rounded-control bg-surface-2 p-3 sm:grid-cols-2">
            <div className="flex items-end gap-2">
              <Field label="SKU-Basis" htmlFor="sku-base" className="flex-1">
                <Input
                  id="sku-base"
                  value={skuBase}
                  placeholder="SHIRT"
                  onChange={(e) => setSkuBase(e.target.value)}
                />
              </Field>
              <Button
                variant="secondary"
                disabled={!skuBase.trim()}
                onClick={() =>
                  applyToAll((row) => ({
                    sku: row.sku || suggestSku(skuBase, row.optionValues, options),
                  }))
                }
              >
                Leere füllen
              </Button>
            </div>
            <div className="flex items-end gap-2">
              <Field label="Preis für alle" htmlFor="bulk-price" className="flex-1">
                <Input
                  id="bulk-price"
                  inputMode="decimal"
                  value={bulkPrice}
                  placeholder="49,90"
                  className="font-mono"
                  onChange={(e) => setBulkPrice(e.target.value)}
                />
              </Field>
              <Button
                variant="secondary"
                disabled={!bulkPrice.trim()}
                onClick={() => applyToAll(() => ({ price: bulkPrice }))}
              >
                Übernehmen
              </Button>
            </div>
          </div>
        ) : null}

        <ul className="divide-y divide-border">
          {variants.map((row, i) => {
            const label = options.length ? variantLabel(row.optionValues, options) : null;
            const err = (field: string) => errors[`variants.${i}.${field}`];
            return (
              <li key={variantKey(row.optionValues, options)} className="py-3 first:pt-0 last:pb-0">
                {label ? (
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{label}</p>
                    {variants.length > 1 ? (
                      <button
                        type="button"
                        className="text-sm text-muted underline-offset-4 hover:text-danger hover:underline"
                        onClick={() => toggleCombo(row.optionValues, true)}
                      >
                        Nicht anbieten
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <div
                  className={cn(
                    "grid gap-3 sm:items-start",
                    smallBusiness
                      ? "sm:grid-cols-[1fr_1fr_8rem_7rem_7rem]"
                      : "sm:grid-cols-[1fr_1fr_8rem_6rem_7rem_7rem]",
                  )}
                >
                  <Field label="SKU" htmlFor={`v-${i}-sku`} error={err("sku")}>
                    <Input
                      id={`v-${i}-sku`}
                      value={row.sku}
                      className="font-mono"
                      autoCapitalize="characters"
                      spellCheck={false}
                      aria-invalid={Boolean(err("sku"))}
                      onChange={(e) => updateRow(i, { sku: e.target.value })}
                    />
                  </Field>
                  <Field label="EAN (optional)" htmlFor={`v-${i}-ean`} error={err("ean")}>
                    <Input
                      id={`v-${i}-ean`}
                      value={row.ean}
                      inputMode="numeric"
                      className="font-mono"
                      aria-invalid={Boolean(err("ean"))}
                      onChange={(e) => updateRow(i, { ean: e.target.value })}
                    />
                  </Field>
                  <Field label="Preis brutto €" htmlFor={`v-${i}-price`} error={err("price")}>
                    <Input
                      id={`v-${i}-price`}
                      value={row.price}
                      inputMode="decimal"
                      placeholder="0,00"
                      className="font-mono"
                      aria-invalid={Boolean(err("price"))}
                      onChange={(e) => updateRow(i, { price: e.target.value })}
                    />
                  </Field>
                  {smallBusiness ? null : (
                    <Field label="USt." htmlFor={`v-${i}-tax`}>
                      <select
                        id={`v-${i}-tax`}
                        value={row.taxRate}
                        onChange={(e) => updateRow(i, { taxRate: Number(e.target.value) })}
                        className="block min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm"
                      >
                        {TAX_RATES.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate} %
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <Field label="Gewicht g" htmlFor={`v-${i}-weight`} error={err("weight")}>
                    <Input
                      id={`v-${i}-weight`}
                      value={row.weight}
                      inputMode="numeric"
                      placeholder="optional"
                      className="font-mono"
                      aria-invalid={Boolean(err("weight"))}
                      onChange={(e) => updateRow(i, { weight: e.target.value })}
                    />
                  </Field>
                  <Field
                    label="Inhalt"
                    htmlFor={`v-${i}-content`}
                    error={err("content")}
                    hint={
                      unitPriceHint(row) ??
                      (i === 0 ? "Für den Grundpreis, z. B. 250 g oder 0,75 l" : undefined)
                    }
                  >
                    <Input
                      id={`v-${i}-content`}
                      value={row.content}
                      placeholder="optional"
                      aria-invalid={Boolean(err("content"))}
                      onChange={(e) => updateRow(i, { content: e.target.value })}
                    />
                  </Field>
                </div>
              </li>
            );
          })}
        </ul>
        {removedCombos.length > 0 ? (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-sm text-muted">Nicht angeboten – antippen, um wieder aufzunehmen:</p>
            <div className="flex flex-wrap gap-2">
              {removedCombos.map((combo) => (
                <button
                  key={variantKey(combo, options)}
                  type="button"
                  className="min-h-9 rounded-full border border-dashed border-border px-3 text-sm text-muted hover:border-brand hover:text-brand"
                  onClick={() => toggleCombo(combo, false)}
                >
                  + {variantLabel(combo, options)}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </Card>

      <div className="sticky bottom-20 z-10 flex justify-end md:bottom-4">
        <Button type="submit" disabled={pending} className="w-full shadow-sm sm:w-auto">
          {pending ? "Speichert …" : "Speichern"}
        </Button>
      </div>
    </form>
  );
}
