import { z } from "zod";
import {
  checkSeo,
  effectiveDescription,
  effectiveTitle,
  entryKey,
  primaryDomain,
  SEO_CHECKS,
  SEO_KIND_LABELS,
  SEO_LIMITS,
  seoOverview,
  setSeoFields,
  withTenant,
  type SeoKind,
} from "@wawisys/db";
import { db } from "../db";
import { seoFaqSchema } from "../seo-faq";
import { shopUrl } from "../urls";
import { tool, ToolError } from "./tools";

/*
 * SEO und GEO über Claude (Phase Q): Titel, Meta-Beschreibung, Hauptkeyword und häufige Fragen
 * jeder Seite lesen und setzen – Startseite, Kategorien, Artikel, Inhaltsseiten und Blog.
 * Recht shop:design wie der SEO-Bereich im Admin. Anders als Designs wirken Änderungen sofort.
 */

const KINDS = ["home", "category", "product", "page", "post"] as const satisfies SeoKind[];

const text = (max: number, what: string) =>
  z.string().trim().max(max, `${what} höchstens ${max} Zeichen.`).optional();

export const SEO_TOOLS = {
  wawisys_seo_read: tool({
    title: "SEO und FAQ lesen",
    description:
      "Liest je Seite des Shops (Startseite, Kategorien, Artikel, Inhaltsseiten, Blog) SEO-Titel, Meta-Beschreibung, Hauptkeyword, häufige Fragen (FAQ für Google und KI-Suche) und die Befunde der Onpage- und GEO-Prüfung. Leere Felder zeigen, was der Shop automatisch nimmt.",
    permission: "shop:design",
    readOnly: true,
    input: {
      kind: z.enum(KINDS).optional().describe("Nur diese Art von Seite"),
      query: z.string().trim().max(200).optional().describe("Name oder Adresse enthält …"),
      only_without_faq: z.boolean().default(false).describe("Nur Seiten ohne häufige Fragen"),
      limit: z.number().int().min(1).max(100).default(30),
      offset: z.number().int().min(0).default(0),
    },
    async run(actor, args) {
      const data = await withTenant(db, actor.tenantId, async (tx) => {
        const overview = await seoOverview(tx);
        return overview ? { overview, domain: await primaryDomain(tx, overview.shopId) } : null;
      });
      if (!data) throw new ToolError("Noch kein Shop angelegt.");
      const { overview } = data;
      const origin = data.domain ? `https://${data.domain}` : shopUrl(overview.shopSlug);
      const findings = checkSeo(overview.entries, overview.shopName);
      const home = overview.entries.find((e) => e.kind === "home");
      const homeDescription = home ? effectiveDescription(home, "").text : "";
      const q = args.query?.toLowerCase();
      const matching = overview.entries.filter(
        (e) =>
          (!args.kind || e.kind === args.kind) &&
          (!q || e.name.toLowerCase().includes(q) || e.path.toLowerCase().includes(q)) &&
          (!args.only_without_faq || e.faq.length === 0),
      );
      const page = matching.slice(args.offset, args.offset + args.limit);
      return {
        shop_url: origin,
        live: overview.live,
        ai_crawlers_allowed: overview.aiCrawlers,
        total: matching.length,
        offset: args.offset,
        limits: {
          title_chars: SEO_LIMITS.titleChars,
          description_chars: SEO_LIMITS.descriptionChars,
          keyword_chars: SEO_LIMITS.keywordChars,
          faq_items: SEO_LIMITS.faqItems,
          faq_question_chars: SEO_LIMITS.faqQuestionChars,
          faq_answer_chars: SEO_LIMITS.faqAnswerChars,
          faq_answer_recommended: `${SEO_LIMITS.faqAnswerMinChars}–${SEO_LIMITS.faqAnswerMaxChars} Zeichen`,
        },
        pages: page.map((e) => ({
          kind: e.kind,
          kind_label: SEO_KIND_LABELS[e.kind],
          id: e.id,
          name: e.name,
          url: `${origin}${e.path === "/" ? "/" : e.path}`,
          seo_title: e.seoTitle,
          seo_description: e.seoDescription,
          seo_keyword: e.seoKeyword,
          shown_title: effectiveTitle(e, overview.shopName),
          shown_description: effectiveDescription(e, e.kind === "home" ? "" : homeDescription).text,
          faq: e.faq,
          ...(e.noindex ? { noindex: e.noindex } : {}),
          findings: findings
            .filter((f) => f.entry === entryKey(e))
            .map((f) => ({
              code: SEO_CHECKS[f.check].code,
              level: SEO_CHECKS[f.check].level,
              title: SEO_CHECKS[f.check].title,
              ...(f.detail ? { detail: f.detail } : {}),
            })),
        })),
      };
    },
  }),

  wawisys_seo_update: tool({
    title: "SEO und FAQ setzen",
    description:
      "Setzt für eine Seite (kind + id aus wawisys_seo_read) SEO-Titel, Meta-Beschreibung, Hauptkeyword und/oder häufige Fragen. Nur angegebene Felder ändern sich; leerer Text = automatisch, faq: [] entfernt alle Fragen, faq ersetzt die Liste ganz. Fragen so formulieren, wie Kunden fragen (mit „?“), Antworten kurz und vollständig, nur belegte Aussagen. Wirkt sofort im Shop – vorher mit der Person abstimmen.",
    permission: "shop:design",
    readOnly: false,
    input: {
      kind: z.enum(KINDS),
      id: z.string().uuid("Unbekannte Seite – id aus wawisys_seo_read nehmen."),
      seo_title: text(SEO_LIMITS.titleChars, "Titel"),
      seo_description: text(SEO_LIMITS.descriptionChars, "Beschreibung"),
      seo_keyword: text(SEO_LIMITS.keywordChars, "Hauptkeyword"),
      faq: seoFaqSchema.optional().describe("Fragen mit Antworten: [{ q, a }]"),
    },
    async run(actor, args) {
      const fields = {
        seoTitle: args.seo_title?.replace(/\s+/g, " "),
        seoDescription: args.seo_description?.replace(/\s+/g, " "),
        seoKeyword: args.seo_keyword?.replace(/\s+/g, " "),
        seoFaq: args.faq,
      };
      if (Object.values(fields).every((v) => v === undefined))
        throw new ToolError("Nichts zu ändern – mindestens ein Feld angeben.");
      const saved = await withTenant(db, actor.tenantId, (tx) =>
        setSeoFields(tx, args.kind, args.id, fields),
      );
      if (!saved) throw new ToolError("Diese Seite gibt es nicht (kind und id prüfen).");
      return {
        outcome: "updated",
        kind: args.kind,
        id: args.id,
        changed: Object.entries(fields)
          .filter(([, v]) => v !== undefined)
          .map(([k]) => k),
      };
    },
  }),
};
