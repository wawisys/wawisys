/*
 * Umzugs-Assistent (Phase U, U4): ein Ablauf über die Bausteine des Umzugs. Reine Regeln – welcher
 * Schritt erledigt ist, ergibt sich aus Fakten (Verbindung, Läufe, Design, Vorschau, Domain); der
 * Assistent speichert selbst nur Wahl des Systems, Design-Entscheidung, „Inhalte überspringen“ und
 * die Bestätigung der Vorschau (migration_plans).
 */

export const UMZUG_STEPS = [
  "system",
  "connect",
  "dryrun",
  "design",
  "import",
  "preview",
  "sync",
  "domain",
] as const;

export type UmzugStepKey = (typeof UMZUG_STEPS)[number];

export const STEP_TITLES: Record<UmzugStepKey, string> = {
  system: "System wählen",
  connect: "Verbinden",
  dryrun: "Probelauf",
  design: "Design",
  import: "Import",
  preview: "Vorschau",
  sync: "Abgleich am Umzugstag",
  domain: "Domain und Eröffnung",
};

export interface UmzugFacts {
  provider: string | null;
  /** shop = bisheriger Online-Shop (Seiten, Design), wawi = Warenwirtschaft */
  kind: "shop" | "wawi" | null;
  connected: boolean;
  /** Letzter fertiger Probelauf oder Import der Artikel */
  dryrunAt: Date | null;
  /** Letzter fertiger Import der Artikel */
  importAt: Date | null;
  designChoice: "own" | "template" | null;
  /** Ein übernommenes Design liegt im Entwurf oder ist seit Beginn veröffentlicht */
  designImported: boolean;
  contentSkipped: boolean;
  /** Letzte fertige Übernahme von Seiten und Blog */
  contentImportAt: Date | null;
  previewConfirmedAt: Date | null;
  /** Eigene Domain bestätigt und mit Zertifikat */
  domainReady: boolean;
  live: boolean;
}

export interface UmzugStep {
  key: UmzugStepKey;
  title: string;
  done: boolean;
  /** Kurz, was fehlt bzw. was erledigt ist */
  hint: string;
}

const after = (a: Date | null, b: Date | null) => Boolean(a && b && a.getTime() > b.getTime());

/** Seiten und Blog gehören nur bei einem bisherigen Online-Shop dazu */
export function contentNeeded(f: UmzugFacts): boolean {
  return f.kind === "shop" && !f.contentSkipped;
}

export function umzugSteps(f: UmzugFacts): UmzugStep[] {
  const content = contentNeeded(f);
  const imported = Boolean(f.importAt) && (!content || Boolean(f.contentImportAt));
  const synced =
    after(f.importAt, f.previewConfirmedAt) &&
    (!content || after(f.contentImportAt, f.previewConfirmedAt));
  const design = f.designChoice === "template" || (f.designChoice === "own" && f.designImported);
  const steps: Record<UmzugStepKey, Omit<UmzugStep, "key" | "title">> = {
    system: {
      done: Boolean(f.provider),
      hint: f.provider ? "Gewählt" : "Woher kommen deine Artikel?",
    },
    connect: {
      done: f.connected,
      hint: f.connected ? "Verbunden, nur lesend" : "Zugang mit Leserechten eintragen",
    },
    dryrun: {
      done: Boolean(f.dryrunAt || f.importAt),
      hint: f.dryrunAt || f.importAt ? "Gelesen, nichts geschrieben" : "Zeigt, was passieren würde",
    },
    design: {
      done: design,
      hint:
        f.designChoice === "template"
          ? "wawisys-Vorlage"
          : design
            ? "Bisheriges Design als Entwurf"
            : f.designChoice === "own"
              ? "Design noch nicht übernommen"
              : "Bisheriges Design oder Vorlage",
    },
    import: {
      done: imported,
      hint: imported
        ? "Übernommen"
        : f.importAt && content
          ? "Artikel übernommen, Seiten und Blog fehlen"
          : "Artikel, Bilder, Kunden" + (f.kind === "shop" ? ", Seiten und Blog" : ""),
    },
    preview: {
      done: Boolean(f.previewConfirmedAt),
      hint: f.previewConfirmedAt ? "Geprüft" : "Shop ansehen, bevor er umzieht",
    },
    sync: {
      done: synced,
      hint: synced ? "Auf dem neuesten Stand" : "Kurz vor dem Umstellen erneut abgleichen",
    },
    domain: {
      done: f.domainReady && f.live,
      hint:
        f.domainReady && f.live
          ? "Domain verbunden, Shop geöffnet"
          : f.domainReady
            ? "Domain verbunden – Shop noch eröffnen"
            : "Domain verbinden und Shop eröffnen",
    },
  };
  return UMZUG_STEPS.map((key) => ({ key, title: STEP_TITLES[key], ...steps[key] }));
}

/** Erster offener Schritt; alles erledigt → der letzte */
export function currentStep(steps: UmzugStep[]): UmzugStepKey {
  return (steps.find((s) => !s.done) ?? steps.at(-1)!).key;
}

/** Schritt aus der Adresse – nur bekannte, und nicht weiter als bis zum ersten offenen */
export function pickStep(steps: UmzugStep[], wanted: string | undefined): UmzugStepKey {
  const current = currentStep(steps);
  const index = UMZUG_STEPS.indexOf(wanted as UmzugStepKey);
  if (index < 0) return current;
  // Ohne gewähltes System und Verbindung lassen sich die späteren Schritte nicht bedienen
  const reachable = Math.max(
    UMZUG_STEPS.indexOf(current),
    steps[1]!.done ? UMZUG_STEPS.length - 1 : 0,
  );
  return index <= reachable ? UMZUG_STEPS[index]! : current;
}
