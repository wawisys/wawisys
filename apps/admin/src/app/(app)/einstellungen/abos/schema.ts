import { z } from "zod";
import { parsePrice } from "@wawisys/db/catalog";
import {
  INTERVAL_UNITS,
  MAX_CANCEL_REASONS,
  OTHER_REASON,
  offerIssue,
  PLAN_SHIPPING,
  planIssues,
  type CancelReason,
  type FixedSchedule,
  type MultiDiscount,
  type PlanGift,
  type PlanMembership,
  type PlanPrepaid,
  type PlanTrial,
  type RetentionOffer,
  type Discount,
  type DiscountStep,
  type PlanTerms,
} from "@wawisys/db/subscriptions";

/*
 * Formular „Abo-Plan“ → Eingabe für createSellingPlan/updateSellingPlan. Beträge kommen als Text
 * („2,50“), Prozent als ganze Zahl. Die fachlichen Grenzen (Laufzeit, Staffel) prüft
 * `planIssues` aus @wawisys/db, damit Admin, API und Claude dieselben Regeln nutzen.
 */

export const DISCOUNT_TYPES = {
  none: "Kein Rabatt",
  percent: "Prozent",
  amount: "Betrag je Stück",
  fixed: "Festpreis je Stück",
} as const;
type DiscountType = keyof typeof DISCOUNT_TYPES;

/** So viele Staffelzeilen zeigt das Formular. */
export const STEP_ROWS = 3;

export type PlanFormData = PlanTerms & { active: boolean };
export type PlanFormResult =
  { ok: true; data: PlanFormData } | { ok: false; fieldErrors: Record<string, string> };

const optionalCount = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 999) {
      ctx.addIssue({ code: "custom", message: "Ganze Zahl ab 1 oder leer lassen." });
      return null;
    }
    return n;
  });

const amount = (required: boolean) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") {
        if (required) ctx.addIssue({ code: "custom", message: "Betrag wie 2,50 eingeben." });
        return null;
      }
      const cents = parsePrice(v);
      if (cents === null) ctx.addIssue({ code: "custom", message: "Betrag wie 2,50 eingeben." });
      return cents;
    });

const formSchema = z.object({
  name: z.string().trim().min(2, "Bitte einen Namen angeben.").max(60, "Höchstens 60 Zeichen."),
  intervalCount: z.coerce
    .number({ message: "Bitte eine Zahl angeben." })
    .int("Bitte eine ganze Zahl angeben."),
  intervalUnit: z.enum(INTERVAL_UNITS, { message: "Bitte eine Einheit wählen." }),
  minDeliveries: optionalCount,
  maxDeliveries: optionalCount,
  setupFee: amount(false),
  minOrderValue: amount(false),
  shipping: z.enum(PLAN_SHIPPING, { message: "Bitte eine Versandregel wählen." }),
  active: z.boolean(),
});

function discountFrom(
  type: string,
  value: string,
  field: string,
  errors: Record<string, string>,
): Discount | null {
  if (!Object.hasOwn(DISCOUNT_TYPES, type)) {
    errors[field] = "Bitte eine Rabattart wählen.";
    return null;
  }
  const kind = type as DiscountType;
  if (kind === "none") return { type: "none" };
  if (kind === "percent") {
    const n = Number(value.trim().replace(",", "."));
    if (!Number.isInteger(n) || n < 1 || n > 100) {
      errors[field] = "Prozent als ganze Zahl von 1 bis 100.";
      return null;
    }
    return { type: "percent", value: n };
  }
  const cents = parsePrice(value);
  if (cents === null) {
    errors[field] = "Betrag wie 2,50 eingeben.";
    return null;
  }
  return { type: kind, value: cents };
}

/** Liest das Formular; `get` liefert den Text eines Feldes ("" wenn leer). */
export function parsePlanForm(get: (name: string) => string, active: boolean): PlanFormResult {
  const fieldErrors: Record<string, string> = {};
  const parsed = formSchema.safeParse({
    name: get("name"),
    intervalCount: get("intervalCount"),
    intervalUnit: get("intervalUnit"),
    minDeliveries: get("minDeliveries"),
    maxDeliveries: get("maxDeliveries"),
    setupFee: get("setupFee"),
    minOrderValue: get("minOrderValue"),
    shipping: get("shipping"),
    active,
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
  }
  const discount = discountFrom(get("discountType"), get("discountValue"), "discount", fieldErrors);
  const discountSteps: DiscountStep[] = [];
  for (let i = 0; i < STEP_ROWS; i++) {
    const from = get(`stepFrom${i}`).trim();
    if (from === "") continue;
    const n = Number(from);
    if (!Number.isInteger(n)) {
      fieldErrors.discountSteps ??= "Lieferung als ganze Zahl angeben, z. B. 4.";
      continue;
    }
    const stepDiscount = discountFrom(
      get(`stepType${i}`),
      get(`stepValue${i}`),
      "discountSteps",
      fieldErrors,
    );
    if (stepDiscount) discountSteps.push({ from: n, discount: stepDiscount });
  }
  // Mehrartikel-Rabatt (S6): leer = keiner
  let multiDiscount: MultiDiscount | null = null;
  const minLines = get("multiMinLines").trim();
  if (minLines !== "") {
    const multi = discountFrom(get("multiType"), get("multiValue"), "multiDiscount", fieldErrors);
    if (multi) multiDiscount = { minLines: Number(minLines), discount: multi };
  }
  // Gratis-Geschenk (S6): ohne Artikel keins; der Titel kommt beim Speichern dazu
  let gift: PlanGift | null = null;
  const giftVariant = get("giftVariantId").trim();
  if (giftVariant !== "") {
    if (!z.uuid().safeParse(giftVariant).success) fieldErrors.gift = "Bitte einen Artikel wählen.";
    else
      gift = {
        variantId: giftVariant,
        quantity: Number(get("giftQuantity").trim() || "1"),
        delivery: Number(get("giftDelivery").trim() || "1"),
        title: "",
      };
  }
  // Probezeit (S7): leer = keine; Rabatt leer = gratis
  let trial: PlanTrial | null = null;
  const trialDays = get("trialDays").trim();
  if (trialDays !== "") {
    trial = { days: Number(trialDays), percent: Number(get("trialPercent").trim() || "100") };
  }
  // Feste Termine (S7): „1, 15“ → [1, 15]; leer = Intervall
  let fixed: FixedSchedule | null = null;
  const fixedDays = get("fixedDays").trim();
  if (fixedDays !== "") {
    fixed = {
      days: fixedDays
        .split(/[\s,;.]+/)
        .filter(Boolean)
        .map(Number),
      cutoffDays: Number(get("fixedCutoff").trim() || "0"),
    };
  }
  // Prepaid (S7): leer = keins
  let prepaid: PlanPrepaid | null = null;
  const prepaidDeliveries = get("prepaidDeliveries").trim();
  if (prepaidDeliveries !== "") {
    prepaid = {
      deliveries: Number(prepaidDeliveries),
      after: get("prepaidAfter") === "continue" ? "continue" : "end",
    };
  }
  // Mitgliedschaft (S8): leer = keine
  let membership: PlanMembership | null = null;
  const memberPercent = get("memberPercent").trim();
  if (memberPercent !== "") membership = { percent: Number(memberPercent) };
  if (!parsed.success || !discount || Object.keys(fieldErrors).length > 0)
    return { ok: false, fieldErrors };

  const { active: isActive, ...rest } = parsed.data;
  const terms: PlanTerms = {
    ...rest,
    setupFee: rest.setupFee ?? 0,
    discount,
    discountSteps: discountSteps.sort((a, b) => a.from - b.from),
    multiDiscount,
    gift,
    trial,
    fixed,
    prepaid,
    membership,
  };
  // Feste Termine liefern monatlich – das Intervall folgt daraus
  if (fixed) {
    terms.intervalUnit = "month";
    terms.intervalCount = 1;
  }
  for (const issue of planIssues(terms)) fieldErrors[issue.field] ??= issue.message;
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data: { ...terms, active: isActive } };
}

/** Formular „Kündigungsgründe“ (S6): Zeile i mit reasonId{i}, reasonLabel{i}, offerType{i} … */
export type ReasonsFormResult =
  { ok: true; reasons: CancelReason[] } | { ok: false; error: string };

export function parseReasonsForm(get: (name: string) => string): ReasonsFormResult {
  const reasons: CancelReason[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < MAX_CANCEL_REASONS; i++) {
    const label = get(`reasonLabel${i}`).trim();
    if (label === "") continue;
    if (label.length > 80)
      return { ok: false, error: `„${label.slice(0, 20)}…“: höchstens 80 Zeichen.` };
    let id = get(`reasonId${i}`).trim();
    if (!/^[a-z0-9_-]{1,40}$/.test(id) || ids.has(id) || id === OTHER_REASON.id) {
      id = `r${Date.now().toString(36)}${i}`;
    }
    ids.add(id);
    const type = get(`offerType${i}`);
    const n = (name: string) => Number(get(`${name}${i}`).trim());
    let offer: RetentionOffer | null = null;
    if (type === "interval" || type === "skip") offer = { type };
    else if (type === "discount")
      offer = { type, percent: n("offerPercent"), deliveries: n("offerDeliveries") };
    else if (type === "pause") offer = { type, days: n("offerDays") };
    else if (type !== "") return { ok: false, error: "Bitte ein Angebot wählen." };
    const issue = offer ? offerIssue(offer) : null;
    if (issue) return { ok: false, error: `„${label}“: ${issue}` };
    reasons.push({ id, label, offer });
  }
  return { ok: true, reasons };
}
