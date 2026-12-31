import { z } from "zod";
import { CATEGORY_INTRO_MAX, CATEGORY_TEXT_MAX, type Category } from "@wawisys/db";

/* Kategorien über die REST-API (Sprint Q11): lesen und Name, Einleitung und Text setzen */

export function categoryJson(c: Category) {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    path: `/kategorie/${c.slug}`,
    intro: c.intro,
    description: c.description,
    members_only: c.membersOnly,
    updated_at: c.updatedAt.toISOString(),
  };
}

export const categoryPatchSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name mindestens 2 Zeichen.")
      .max(80, "Name höchstens 80 Zeichen.")
      .optional(),
    intro: z
      .string()
      .max(CATEGORY_INTRO_MAX, `intro höchstens ${CATEGORY_INTRO_MAX} Zeichen.`)
      .optional(),
    description: z
      .string()
      .max(CATEGORY_TEXT_MAX, `description höchstens ${CATEGORY_TEXT_MAX} Zeichen.`)
      .optional(),
  })
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: "Nichts zu ändern – name, intro oder description angeben.",
  });
