import type { ReactNode } from "react";
import type { SectionInstance, SectionType } from "@wawisys/db/sections";
import type { Front } from "@/lib/front";

export interface SectionContext {
  front: Front;
  /** Basis-Pfad für Links (shopBase) */
  base: string;
  /** Kunde ist Mitglied (S8): sieht auch „nur für Mitglieder“ */
  member: boolean;
  /** Erster Abschnitt mit Bildern: Bilder sofort laden (LCP) */
  priority: boolean;
}

/** null = Abschnitt hat nichts zu zeigen und fällt weg */
export type Renderer<T extends SectionType> = (
  section: SectionInstance<T>,
  ctx: SectionContext,
) => Promise<ReactNode | null>;
