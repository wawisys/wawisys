import { THEME_LIMITS, type ShopTheme } from "@wawisys/db/theme";
import { Card, Field, Input, Textarea } from "@wawisys/ui";

/** Texte des Designs: Banner, Vorteile-Leiste, Textblock (nur Text, kein HTML) */
export function ContentFields({
  theme,
  heroPreview,
  errors,
  v,
}: {
  theme: ShopTheme;
  heroPreview: string | null;
  errors: Record<string, string>;
  v: (name: string, fallback: string) => string;
}) {
  return (
    <>
      <Card className="space-y-4">
        <h2 className="font-medium">Banner</h2>
        <Field
          label="Überschrift"
          htmlFor="heroTitle"
          error={errors.heroTitle}
          hint="Leer = Name des Shops"
        >
          <Input
            id="heroTitle"
            name="heroTitle"
            defaultValue={v("heroTitle", theme.heroTitle)}
            maxLength={THEME_LIMITS.heroTitle}
          />
        </Field>
        <Field label="Text" htmlFor="heroText" error={errors.heroText}>
          <Input
            id="heroText"
            name="heroText"
            defaultValue={v("heroText", theme.heroText)}
            maxLength={THEME_LIMITS.heroText}
          />
        </Field>
        <Field label="Knopf" htmlFor="heroCta" error={errors.heroCta}>
          <Input
            id="heroCta"
            name="heroCta"
            defaultValue={v("heroCta", theme.heroCta)}
            maxLength={THEME_LIMITS.heroCta}
          />
        </Field>
        {heroPreview ? (
          <div className="space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- Vorschau aus dem Speicher */}
            <img
              src={heroPreview}
              alt="Aktuelles Bannerbild"
              className="h-32 w-full rounded-control object-cover"
            />
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="removeHeroImage" className="size-4 accent-brand" />{" "}
              Bannerbild entfernen
            </label>
          </div>
        ) : null}
        <Field
          label={heroPreview ? "Neues Bannerbild" : "Bannerbild (optional)"}
          htmlFor="heroImage"
          error={errors.heroImage}
          hint="Querformat, mind. 1600 px breit. JPG, PNG, WebP oder AVIF."
        >
          <Input
            id="heroImage"
            name="heroImage"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="py-2"
          />
        </Field>
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="font-medium">Vorteile-Leiste</h2>
          <p className="text-sm text-muted">
            Bis zu drei kurze Versprechen, z. B. „Versand in 1–2 Tagen“.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <Field key={n} label={`Vorteil ${n}`} htmlFor={`usp${n}`} error={errors[`usp${n}`]}>
              <Input
                id={`usp${n}`}
                name={`usp${n}`}
                defaultValue={v(`usp${n}`, theme.usps[n - 1] ?? "")}
                maxLength={THEME_LIMITS.usp}
              />
            </Field>
          ))}
        </div>
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="font-medium">Textblock</h2>
          <p className="text-sm text-muted">
            Ein Absatz über deinen Shop, z. B. woher die Ware kommt. Sichtbar, wenn der Abschnitt
            „Textblock“ eingeschaltet ist.
          </p>
        </div>
        <Field label="Überschrift" htmlFor="textTitle" error={errors.textTitle}>
          <Input
            id="textTitle"
            name="textTitle"
            defaultValue={v("textTitle", theme.textBlock.title)}
            maxLength={THEME_LIMITS.textTitle}
          />
        </Field>
        <Field label="Text" htmlFor="textBody" error={errors.textBody}>
          <Textarea
            id="textBody"
            name="textBody"
            rows={4}
            defaultValue={v("textBody", theme.textBlock.text)}
            maxLength={THEME_LIMITS.textBody}
          />
        </Field>
      </Card>
    </>
  );
}
