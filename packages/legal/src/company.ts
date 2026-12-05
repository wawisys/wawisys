/*
 * Betreiber von wawisys (Len, 27.10.2026: Studio Luy UG statt Len Messerschmidt e.K.). Alle
 * Rechtstexte – Impressum, AGB, Datenschutz, AVV, auch das AVV-PDF im Admin – lesen von hier.
 * Firma, Sitz und Registernummer stehen ohnehin im Handelsregister.
 */
export const OPERATOR = {
  name: "Studio Luy UG (haftungsbeschränkt)",
  anschrift: ["Norderreihe 21", "22767 Hamburg"],
  land: "Deutschland",
  /** Vertretungsberechtigt und Ansprechpartner für Vertrag, Support und Datenschutz */
  geschaeftsfuehrer: "Len Messerschmidt",
  registergericht: "Amtsgericht Hamburg",
  registernummer: "HRB 195975",
  ustId: "DE459298622",
  kontakt: "hello@wawisys.com",
  /** Meldungen nach dem Digital Services Act und zu rechtswidrigen Inhalten in Shops */
  abuse: "hello@wawisys.com",
  /** Kein Datenschutzbeauftragter benannt (Schwelle § 38 BDSG nicht erreicht) */
  hasDpo: false,
  aufsicht: {
    name: "Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit",
    url: "https://datenschutz-hamburg.de",
  },
} as const;

/** Die Rechtstexte liegen auf der Website; Admin und Mails verlinken dorthin */
export const LEGAL_URLS = {
  imprint: "https://wawisys.com/impressum",
  terms: "https://wawisys.com/agb",
  dpa: "https://wawisys.com/avv",
  privacy: "https://wawisys.com/datenschutz",
  subprocessors: "https://wawisys.com/unterauftragsverarbeiter",
} as const;

/** „Studio Luy UG (haftungsbeschränkt), Norderreihe 21, 22767 Hamburg“ */
export const operatorLine = () => `${OPERATOR.name}, ${OPERATOR.anschrift.join(", ")}`;
