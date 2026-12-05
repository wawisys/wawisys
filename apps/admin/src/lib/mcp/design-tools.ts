import { z } from "zod";
import {
  createPreviewToken,
  DesignError,
  designImages,
  getDesign,
  saveDraft,
  takeToken,
  withTenant,
  type ShopTheme,
} from "@wawisys/db";
import {
  ADVANCED_COLORS,
  BUTTON_STYLES,
  CARD_SHADOWS,
  FONTS,
  HEADING_WEIGHTS,
  HERO_HEIGHTS,
  HERO_OVERLAY_MAX,
  SPACING_SCALE,
  TILE_ASPECTS,
  TRACKINGS,
  TYPE_SCALES,
  FONT_PAIRS,
  HOME_LAYOUTS,
  PRODUCT_LAYOUTS,
  RADII,
  SECTIONS,
  SPACINGS,
  THEME_LIMITS,
  themeDiff,
} from "@wawisys/db/theme";
import { CSS_ANCHORS, CUSTOM_CSS_MAX } from "@wawisys/db/theme-css";
import { removeImage } from "@wawisys/media";
import { db } from "../db";
import {
  CLAUDE_DRAFTS_PER_HOUR,
  dropIfUnused,
  pickHeroImage,
  previewUrl,
  shopImageUrl,
} from "../design";
import { importSiteDesign, normalizeSiteUrl } from "../site-design-fetch";
import { importDesign, ImportError } from "../design-import-run";
import { limitsOf } from "../plan";
import { STORAGE_ROOT } from "../storage";
import { applyThemeInput, themeInputSchema } from "../theme-input";
import { shopUrl } from "../urls";
import { DESIGN_GUIDE_URI } from "./design-guide";
import { tool, ToolError, type McpActor } from "./tools";

/*
 * Claude gestaltet den Shop (Phase G, ENTSCHEIDUNGEN.md Punkt 37): lesen, Entwurf ändern, Bilder
 * aus dem Bestand wählen, Vorschau-Link. Absichtlich kein Werkzeug zum Veröffentlichen – das macht
 * die Person im Admin, nachdem sie die Vorschau gesehen hat. Alles mit dem Recht `shop:design`.
 */

const PUBLISH_HINT =
  "Veröffentlichen kann nur die Person selbst: im Admin unter Einstellungen → Shop gestalten.";

async function loadDesign(actor: McpActor) {
  const design = await withTenant(db, actor.tenantId, (tx) => getDesign(tx));
  if (!design) throw new ToolError("Diese Firma hat noch keinen Shop.");
  return design;
}

/** Theme für Claude: Bannerbild als Kennung und Adresse statt Speicherpfad */
function present(slug: string, theme: ShopTheme) {
  const image = theme.heroImage;
  return {
    ...theme,
    heroImage: image
      ? {
          id: `banner-${image.basePath.split("/").at(-1)}`,
          url: shopImageUrl(slug, image),
          width: image.width,
          height: image.height,
        }
      : null,
  };
}

const choices = <T extends Record<string, { label: string; description?: string }>>(o: T) =>
  Object.entries(o).map(([id, v]) => ({ id, label: v.label, description: v.description }));

export const DESIGN_TOOLS = {
  wawisys_design_read: tool({
    title: "Shop-Design lesen",
    description:
      "Liest das Shop-Design: live, den offenen Entwurf (mit Unterschieden zu live) und alle Möglichkeiten – Schriftpaare, Layouts von Start- und Produktseite, Abschnitte, Ecken, Abstände, Textlängen. Vor dem Gestalten aufrufen; den Leitfaden gibt es als Ressource " +
      `${DESIGN_GUIDE_URI}.`,
    permission: "shop:design",
    readOnly: true,
    input: {},
    async run(actor) {
      const design = await loadDesign(actor);
      const { limits } = await limitsOf(actor.tenantId);
      return {
        shop_url: shopUrl(design.slug),
        advanced_allowed: limits.design,
        live: present(design.slug, design.live),
        draft: design.draft ? present(design.slug, design.draft) : null,
        draft_updated_at: design.draftUpdatedAt?.toISOString() ?? null,
        draft_by_claude: design.draftByClaude,
        draft_changes: design.draft ? themeDiff(design.live, design.draft) : [],
        options: {
          fontPair: Object.entries(FONT_PAIRS).map(([id, p]) => ({
            id,
            label: p.label,
            heading: p.heading,
            body: p.body,
          })),
          homeLayout: choices(HOME_LAYOUTS),
          productLayout: choices(PRODUCT_LAYOUTS),
          sections: Object.entries(SECTIONS).map(([id, label]) => ({ id, label })),
          radius: Object.entries(RADII).map(([id, r]) => ({ id, label: r.label })),
          spacing: Object.entries(SPACINGS).map(([id, s]) => ({ id, label: s.label })),
          // Theme v3 – nur wenn advanced_allowed (Tarif Shop und Team)
          advanced: {
            colors: Object.entries(ADVANCED_COLORS).map(([id, label]) => ({ id, label })),
            colors_note: "#rrggbb oder null (Standard); alles mit Kontrast ≥ 4,5 : 1 geprüft",
            fonts: Object.entries(FONTS).map(([id, f]) => ({ id, kind: f.kind })),
            fonts_note:
              "headingFont/bodyFont: Schrift aus fonts, „eigene“ (nur wenn customFont gesetzt; hochladen nur im Admin) oder null (aus dem Schriftpaar)",
            typeScale: Object.keys(TYPE_SCALES),
            headingWeight: Object.keys(HEADING_WEIGHTS),
            headingTracking: Object.keys(TRACKINGS),
            button_style: Object.keys(BUTTON_STYLES),
            card_shadow: Object.keys(CARD_SHADOWS),
            tileAspect: Object.keys(TILE_ASPECTS),
            header_logo: ["links", "mitte"],
            hero_height: Object.keys(HERO_HEIGHTS),
            hero_overlay: `0–${HERO_OVERLAY_MAX} (%) oder null für den Verlauf`,
            hero_align: ["links", "mitte"],
            spacingScale: `${SPACING_SCALE.min}–${SPACING_SCALE.max} oder null`,
            customCss: {
              note: 'Zusatz-CSS (advanced.customCss): nur Selektoren auf diese Ankerpunkte, z. B. [data-wws="banner-titel"]:hover; Eigenschaften: Farben, Rahmen, Schatten, Schrift, Abstände – kein display/position/opacity/transform/content/url()/@import. Kasse und Bestellseiten zeigen nie Zusatz-CSS. Erst die Tokens oben nutzen, CSS nur für den letzten Schliff.',
              anchors: Object.entries(CSS_ANCHORS).map(([id, label]) => ({ id, label })),
              max_bytes: CUSTOM_CSS_MAX,
            },
          },
          colors:
            "#rrggbb; Hauptfarbe auf Weiß und Schrift auf beiden Farben mit Kontrast ≥ 4,5 : 1",
          max_lengths: THEME_LIMITS,
        },
        publish: PUBLISH_HINT,
      };
    },
  }),

  wawisys_design_draft: tool({
    title: "Shop-Design entwerfen",
    description:
      "Ändert den Entwurf des Shop-Designs – nur die angegebenen Felder, der Rest bleibt, auch innerhalb von advanced. Der Live-Shop bleibt unverändert. Farben werden auf Lesbarkeit geprüft und sonst mit Begründung abgelehnt. advanced (Farben im Detail, Schriften, Knöpfe, Karten, Kopfzeile, Banner) nur wenn wawisys_design_read advanced_allowed meldet. heroImage: Kennung aus wawisys_design_images oder null (kein Bild). Danach wawisys_design_preview. " +
      PUBLISH_HINT,
    permission: "shop:design",
    readOnly: false,
    input: {
      ...themeInputSchema.shape,
      heroImage: z
        .string()
        .max(80)
        .nullable()
        .optional()
        .describe("Bannerbild: Kennung aus wawisys_design_images, null = ohne Bild"),
    },
    async run(actor, args) {
      const { heroImage: imageId, ...fields } = args;
      if (Object.keys(fields).length === 0 && imageId === undefined) {
        throw new ToolError("Keine Änderung angegeben.");
      }
      const allowed = takeToken(
        `design:${actor.tenantId}`,
        CLAUDE_DRAFTS_PER_HOUR,
        Date.now(),
        3_600_000,
      );
      if (allowed !== true) {
        throw new ToolError(
          `Höchstens ${CLAUDE_DRAFTS_PER_HOUR} Entwurfsänderungen je Stunde – wieder möglich in ${Math.ceil(allowed / 60)} Minuten.`,
        );
      }

      if (fields.advanced && !(await limitsOf(actor.tenantId)).limits.design) {
        throw new ToolError(
          "Die erweiterte Gestaltung (advanced) gibt es ab dem Tarif Shop. Die übrigen Felder gehen.",
        );
      }
      const design = await loadDesign(actor);
      const base = design.draft ?? design.live;
      const applied = applyThemeInput(base, fields);
      if (!applied.ok) {
        const messages = Object.entries(applied.fieldErrors).map(([f, m]) => `${f}: ${m}`);
        throw new ToolError(messages.join(" "));
      }

      let heroImage = base.heroImage;
      if (imageId === null) heroImage = null;
      else if (imageId !== undefined) {
        heroImage = await pickHeroImage(actor.tenantId, design.shopId, imageId);
        if (!heroImage) {
          throw new ToolError(
            `Unbekanntes Bild „${imageId}“ – Kennungen aus wawisys_design_images.`,
          );
        }
      }
      // Ein Artikelbild ist frisch kopiert und gehört noch keinem Design
      const copied = imageId?.startsWith("artikel-") ? heroImage : null;

      let saved: ShopTheme;
      try {
        saved = await withTenant(db, actor.tenantId, (tx) =>
          saveDraft(tx, design.shopId, { ...applied.theme, heroImage }, { byClaude: true }),
        );
      } catch (error) {
        if (copied) await removeImage(STORAGE_ROOT, copied);
        if (error instanceof DesignError) throw new ToolError(error.message);
        throw error;
      }
      if (base.heroImage?.basePath !== heroImage?.basePath) {
        await dropIfUnused(actor.tenantId, design.shopId, base.heroImage);
      }
      return {
        saved: "Entwurf",
        draft_changes: themeDiff(design.live, saved),
        next: "Vorschau-Link mit wawisys_design_preview holen und der Person geben.",
        publish: PUBLISH_HINT,
      };
    },
  }),

  wawisys_design_import: tool({
    title: "Entwurf aus Figma oder Claude übernehmen",
    description:
      "Übernimmt einen vorhandenen Entwurf in den Shop-Entwurf (nur Tarif Shop und Team): tokens = Design-Tokens im W3C-Format (z. B. Figma-Variablen über den Figma-Connector oder einen Tokens-Studio-Export), theme = Felder wie bei wawisys_design_draft für alles, was du selbst aus dem Entwurf abgelesen hast (z. B. aus einem Claude-Artifact oder Screenshot), notes = was sich nicht übernehmen ließ. Zu schwache Farben werden behutsam lesbar gemacht statt abgelehnt. Antwortet mit einem Bericht (übernommen / angepasst / nicht möglich) – gib ihn der Person weiter, dann wawisys_design_preview. Leitfaden: " +
      `${DESIGN_GUIDE_URI}. ` +
      PUBLISH_HINT,
    permission: "shop:design",
    readOnly: false,
    input: {
      source: z
        .string()
        .min(2)
        .max(120)
        .describe("Woher der Entwurf kommt, z. B. „Figma: Herbstkollektion“"),
      tokens: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("Design-Tokens (W3C: Gruppen mit $type/$value)"),
      theme: themeInputSchema.optional().describe("Eigene Zuordnung, überschreibt die Tokens"),
      notes: z
        .array(z.string().max(200))
        .max(20)
        .optional()
        .describe("Was aus dem Entwurf nicht übernommen werden konnte"),
    },
    async run(actor, args) {
      if (!args.tokens && !args.theme) {
        throw new ToolError("tokens oder theme angeben.");
      }
      if (!(await limitsOf(actor.tenantId)).limits.design) {
        throw new ToolError(
          "Die Übernahme eines Entwurfs gibt es ab dem Tarif Shop. Mit wawisys_design_draft gehen Farben, Schriftpaar, Layouts, Ecken und Abstände.",
        );
      }
      const allowed = takeToken(
        `design:${actor.tenantId}`,
        CLAUDE_DRAFTS_PER_HOUR,
        Date.now(),
        3_600_000,
      );
      if (allowed !== true) {
        throw new ToolError(
          `Höchstens ${CLAUDE_DRAFTS_PER_HOUR} Entwurfsänderungen je Stunde – wieder möglich in ${Math.ceil(allowed / 60)} Minuten.`,
        );
      }
      try {
        const result = await importDesign({
          tenantId: actor.tenantId,
          source: args.source,
          tokens: args.tokens,
          theme: args.theme,
          notes: args.notes,
          by: { claude: true },
        });
        return {
          saved: "Entwurf",
          report: result.report,
          draft_changes: result.changes,
          next: "Bericht der Person zeigen, dann Vorschau-Link mit wawisys_design_preview holen.",
          publish: PUBLISH_HINT,
        };
      } catch (error) {
        if (error instanceof ImportError) throw new ToolError(error.message);
        throw error;
      }
    },
  }),

  wawisys_design_from_url: tool({
    title: "Design einer bestehenden Website übernehmen",
    description:
      "Liest Farben, Schriften, Ecken, Knopfstil und Logo von der bisherigen Website der Firma (z. B. beim Umzug) und legt daraus einen Shop-Entwurf an (nur Tarif Shop und Team). Kein fremdes HTML/CSS. Vorher mit der Person klären, dass die Website ihr gehört (owner_confirmed). Antwortet mit Bericht (übernommen / angepasst / nicht möglich) – weitergeben, dann wawisys_design_preview; nachbessern mit wawisys_design_draft. " +
      PUBLISH_HINT,
    permission: "shop:design",
    readOnly: false,
    input: {
      url: z
        .string()
        .min(4)
        .max(300)
        .describe("Adresse der bisherigen Website, z. B. https://mein-shop.de"),
      owner_confirmed: z
        .literal(true)
        .describe(
          "Die Person hat bestätigt, dass die Website ihr gehört und sie Design und Logo verwenden darf",
        ),
    },
    async run(actor, args) {
      if (!(await limitsOf(actor.tenantId)).limits.design) {
        throw new ToolError("Das bisherige Design übernehmen gibt es ab dem Tarif Shop.");
      }
      const url = normalizeSiteUrl(args.url);
      if (!url) throw new ToolError("Keine gültige Adresse (https://…).");
      const allowed = takeToken(
        `design:${actor.tenantId}`,
        CLAUDE_DRAFTS_PER_HOUR,
        Date.now(),
        3_600_000,
      );
      if (allowed !== true) {
        throw new ToolError(
          `Höchstens ${CLAUDE_DRAFTS_PER_HOUR} Entwurfsänderungen je Stunde – wieder möglich in ${Math.ceil(allowed / 60)} Minuten.`,
        );
      }
      try {
        const result = await importSiteDesign({
          tenantId: actor.tenantId,
          url,
          by: { claude: true },
        });
        return {
          saved: "Entwurf",
          read_from: result.url,
          report: result.report,
          next: "Bericht der Person zeigen, dann Vorschau-Link mit wawisys_design_preview holen.",
          publish: PUBLISH_HINT,
        };
      } catch (error) {
        if (error instanceof ImportError) throw new ToolError(error.message);
        throw new ToolError(
          `${url.host} ließ sich nicht auslesen – ist die Seite öffentlich erreichbar?`,
        );
      }
    },
  }),

  wawisys_design_images: tool({
    title: "Bilder fürs Banner",
    description:
      "Vorhandene Bilder, die als Bannerbild in Frage kommen: Bannerbilder aus Shop, Entwurf und früheren Versionen sowie das erste Bild jedes aktiven Artikels – mit Kennung, Größe und Adresse zum Anschauen. Hochladen geht nur im Admin.",
    permission: "shop:design",
    readOnly: true,
    input: {},
    async run(actor) {
      const design = await loadDesign(actor);
      const images = await withTenant(db, actor.tenantId, (tx) => designImages(tx, design.shopId));
      return {
        count: images.length,
        hint: "Querformat (breiter als hoch) eignet sich am besten fürs Banner.",
        images: images.map((i) => ({
          id: i.id,
          label: i.label,
          width: i.image.width,
          height: i.image.height,
          url: shopImageUrl(design.slug, i.image),
        })),
      };
    },
  }),

  wawisys_design_preview: tool({
    title: "Vorschau-Link",
    description:
      "Neuer Vorschau-Link auf den Entwurf, 24 Stunden gültig (ein älterer Link endet). Wer ihn öffnet, sieht den Shop mit dem Entwurf; der Live-Shop bleibt unverändert.",
    permission: "shop:design",
    readOnly: false,
    input: {},
    async run(actor) {
      const design = await loadDesign(actor);
      try {
        const { token, expiresAt } = await withTenant(db, actor.tenantId, (tx) =>
          createPreviewToken(tx, design.shopId),
        );
        return {
          url: previewUrl(design.slug, token),
          expires_at: expiresAt.toISOString(),
          publish: PUBLISH_HINT,
        };
      } catch (error) {
        if (error instanceof DesignError) throw new ToolError(error.message);
        throw error;
      }
    },
  }),
};
