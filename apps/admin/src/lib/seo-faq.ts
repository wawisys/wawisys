import { z } from "zod";
import { SEO_LIMITS } from "@wawisys/db/seo";

/** Häufige Fragen – auch von API und MCP genutzt; leere Paare fallen beim Speichern weg */
export const seoFaqSchema = z
  .array(
    z.object({
      q: z
        .string()
        .trim()
        .max(
          SEO_LIMITS.faqQuestionChars,
          `Frage höchstens ${SEO_LIMITS.faqQuestionChars} Zeichen.`,
        ),
      a: z
        .string()
        .trim()
        .max(SEO_LIMITS.faqAnswerChars, `Antwort höchstens ${SEO_LIMITS.faqAnswerChars} Zeichen.`),
    }),
  )
  .max(SEO_LIMITS.faqItems, `Höchstens ${SEO_LIMITS.faqItems} Fragen.`)
  .refine((items) => items.every((f) => !f.q === !f.a), "Jede Frage braucht eine Antwort.");
