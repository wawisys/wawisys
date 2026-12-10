"use client";

import type { Field as FieldDef } from "@wawisys/db/sections";
import { Field, Input, Textarea } from "@wawisys/ui";
import { COLOR_START } from "@/lib/page-editor";
import { useEditorData } from "./editor-data";
import { ImageInput } from "./image-input";
import { LinkInput } from "./link-input";
import { ProductsInput } from "./products-input";

const SELECT =
  "block w-full min-h-11 rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

/** Eine Einstellung, erzeugt aus der Beschreibung in der Registry */
export function FieldInput({
  id,
  field,
  value,
  onChange,
}: {
  id: string;
  field: FieldDef;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const { images, categories } = useEditorData();
  const common = { label: field.label, htmlFor: id, hint: field.help };
  switch (field.kind) {
    case "text":
      return (
        <Field {...common}>
          <Input
            id={id}
            value={String(value ?? "")}
            maxLength={field.max}
            onChange={(e) => onChange(e.target.value)}
          />
        </Field>
      );
    case "link":
      return (
        <Field {...common}>
          <LinkInput id={id} value={String(value ?? "")} onChange={onChange} />
        </Field>
      );
    case "textarea":
    case "richtext":
      return (
        <Field {...common}>
          <Textarea
            id={id}
            rows={field.kind === "richtext" ? 8 : 4}
            value={String(value ?? "")}
            maxLength={field.max}
            onChange={(e) => onChange(e.target.value)}
          />
        </Field>
      );
    case "select":
      return (
        <Field {...common}>
          <select
            id={id}
            className={SELECT}
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
          >
            {Object.entries(field.options).map(([key, label]) => (
              <option key={key} value={key}>
                {String(label)}
              </option>
            ))}
          </select>
        </Field>
      );
    case "range":
      return (
        <Field {...common}>
          <div className="flex items-center gap-3">
            <input
              id={id}
              type="range"
              min={field.min}
              max={field.max}
              step={field.step}
              value={Number(value)}
              onChange={(e) => onChange(Number(e.target.value))}
              className="h-11 flex-1 accent-brand"
            />
            <span className="w-16 text-right text-sm tabular-nums">
              {Number(value)}
              {field.unit ? ` ${field.unit}` : ""}
            </span>
          </div>
        </Field>
      );
    case "toggle":
      return (
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
          {field.label}
          <input
            id={id}
            type="checkbox"
            checked={value === true}
            onChange={(e) => onChange(e.target.checked)}
            className="size-5 accent-brand"
          />
        </label>
      );
    case "color":
      return (
        <Field {...common}>
          <div className="flex items-center gap-3">
            <label className="-ml-3 flex size-11 shrink-0 cursor-pointer items-center justify-center">
              <input
                type="checkbox"
                checked={value !== null}
                onChange={(e) => onChange(e.target.checked ? COLOR_START : null)}
                aria-label={`${field.label}: eigene Farbe`}
                className="size-4 accent-brand"
              />
            </label>
            <input
              id={id}
              type="color"
              value={typeof value === "string" ? value : COLOR_START}
              disabled={value === null}
              onChange={(e) => onChange(e.target.value)}
              className="h-11 w-16 cursor-pointer rounded-control border border-border bg-surface disabled:opacity-40"
            />
            <span className="font-mono text-sm text-muted">
              {typeof value === "string" ? value : "aus dem Design"}
            </span>
          </div>
        </Field>
      );
    case "image":
      return (
        <ImageInput id={id} label={field.label} value={value} images={images} onChange={onChange} />
      );
    case "category":
      return (
        <Field {...common}>
          <select
            id={id}
            className={SELECT}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value || null)}
          >
            <option value="">Keine gewählt</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      );
    case "product":
    case "products":
      return (
        <ProductsInput
          id={id}
          label={field.label}
          hint={field.help}
          max={field.kind === "products" ? field.max : 1}
          value={
            field.kind === "products"
              ? Array.isArray(value)
                ? (value as string[])
                : []
              : typeof value === "string"
                ? [value]
                : []
          }
          onChange={(ids) => onChange(field.kind === "products" ? ids : (ids[0] ?? null))}
        />
      );
  }
}
