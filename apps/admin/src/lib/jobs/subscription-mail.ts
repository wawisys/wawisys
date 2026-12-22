import {
  applyMailTemplate,
  describeSchedule,
  isMailTemplateKey,
  finishJob,
  formatDeliveryDate,
  getMailTemplate,
  getSubscriptionMailContext,
  withTenant,
  eq,
  schema,
  sql,
  type ClaimedJob,
  type MailParts,
  type MailTemplateKey,
  type MailTemplateText,
  type MailValues,
  type SubscriptionMail,
} from "@wawisys/db";
import { formatPrice } from "@wawisys/db/catalog";
import { db } from "../db";
import { env } from "../env";
import { sendMail, type Mail } from "../mail";
import { shopUrl } from "../urls";
import { formatIban, render } from "./order-mail";

/*
 * Mails zu Verlängerungen (Sprint S3): Erinnerung vor der Abbuchung (zugleich
 * SEPA-Vorabankündigung mit Betrag und Datum), Bestätigung der Lieferung, Rechnung im
 * Rechnungsmodus, abgelehnte Zahlung, ausgefallene Lieferung, Ende des Abos. Kunde und Händler.
 */

type MailContext = NonNullable<Awaited<ReturnType<typeof getSubscriptionMailContext>>>;

/**
 * Kontext einer Mail plus Vorlage des Händlers (S9) und Versandweg – die Vorschau im Admin fängt
 * die Mail ab, statt sie zu senden.
 */
type Context = MailContext & {
  key: MailTemplateKey;
  template: MailTemplateText | null;
  send: (mail: Mail) => Promise<void>;
};

/** Werte der Platzhalter in Mailvorlagen */
function placeholderValues(ctx: Context): MailValues {
  const { contract, order, cycle, quote } = ctx;
  const date = cycle?.dueAt ?? contract.nextAt;
  const amount = order?.total ?? quote?.total ?? null;
  return {
    // Beim Geschenk-Abo geht die Mail an die beschenkte Person (Lieferadresse)
    kunde:
      ctx.key === "subscription_gift"
        ? contract.shippingAddress.name
        : contract.billingAddress.name || contract.shippingAddress.name,
    shop: ctx.shop.name,
    abo: contract.terms.name,
    abo_nummer: String(contract.number),
    lieferung: String(order?.subscriptionCycle ?? cycle?.cycle ?? contract.deliveries + 1),
    datum: date ? formatDeliveryDate(date) : undefined,
    betrag: amount === null ? undefined : formatPrice(amount),
    bestellnummer: order ? String(order.number) : undefined,
  };
}

/** Eigene Texte des Händlers anwenden; Betreff mit „[Test]“ davor, wenn nötig */
function customize(ctx: Context, base: MailParts): MailParts {
  const mail = applyMailTemplate(base, ctx.template, placeholderValues(ctx));
  return { ...mail, subject: `${test(ctx)}${mail.subject}` };
}

const test = (ctx: Context) => (ctx.test ? "[Test] " : "");

function aboName({ contract }: Context) {
  return `„${contract.terms.name}“ (Abo ${contract.number}, ${describeSchedule(contract.terms)})`;
}

function cancelHint({ shop }: Context) {
  return `Dein Abo verwalten (pausieren, Lieferung überspringen, Termin verschieben): ${shopUrl(shop.slug)}/abo – kündigen kannst du jederzeit auch ohne Anmeldung unter ${shopUrl(shop.slug)}/kuendigen.`;
}

/** Positionen der Bestellung bzw. – ohne Bestellung – der kommenden Lieferung */
function lines(ctx: Context): [string, string][] {
  if (ctx.order) {
    return [
      ...ctx.order.items.map((i): [string, string] => [
        `${i.quantity} × ${i.title}${i.label ? ` (${i.label})` : ""}`,
        formatPrice(i.lineTotal),
      ]),
      // Ohne Paket (S8) keine Versandzeile
      ...(ctx.order.ships
        ? [
            [
              "Versand",
              ctx.order.shippingCost === 0 ? "kostenlos" : formatPrice(ctx.order.shippingCost),
            ] as [string, string],
          ]
        : []),
      ["Gesamt", formatPrice(ctx.order.total)],
    ];
  }
  const quote = ctx.quote!;
  return [
    ...[...quote.lines, ...quote.extras].map((l): [string, string] => [
      `${l.quantity} × ${l.title}${l.label ? ` (${l.label})` : ""}${l.oneTimeId ? ", einmalig" : ""} à ${formatPrice(l.unitPrice)}`,
      formatPrice(l.unitPrice * l.quantity),
    ]),
    ...(quote.shipping === null
      ? []
      : [
          ["Versand", quote.shipping === 0 ? "kostenlos" : formatPrice(quote.shipping)] as [
            string,
            string,
          ],
        ]),
    ...(quote.total === null ? [] : [["Gesamt", formatPrice(quote.total)] as [string, string]]),
  ];
}

function merchantAddress({ company, ownerEmail }: Context) {
  return company?.email ?? ownerEmail;
}

async function toCustomer(
  ctx: Context,
  subject: string,
  heading: string,
  paragraphs: string[],
  /** Beschriftung des Links zur Bestellseite (dort gibt es auch „Jetzt bezahlen“) */
  linkLabel = "Bestellung ansehen",
  /** Eigener Knopf statt des Links zur Bestellung */
  button?: { label: string; url: string },
) {
  const mail = customize(ctx, { subject, heading, paragraphs });
  await ctx.send({
    to: ctx.contract.email,
    fromName: ctx.shop.name,
    replyTo: ctx.company?.email ?? undefined,
    subject: mail.subject,
    ...render(
      mail.heading,
      mail.paragraphs,
      lines(ctx),
      button ??
        (ctx.order
          ? {
              label: linkLabel,
              url: `${shopUrl(ctx.shop.slug)}/bestellung/${ctx.order.statusToken}`,
            }
          : undefined),
    ),
  });
}

async function toMerchant(ctx: Context, subject: string, paragraphs: string[]) {
  const to = merchantAddress(ctx);
  if (!to) return;
  await ctx.send({
    to,
    replyTo: ctx.contract.email,
    subject: `${test(ctx)}${subject}`,
    ...render(
      subject,
      [...paragraphs, `Kunde: ${ctx.contract.email}`],
      lines(ctx),
      ctx.order
        ? { label: "Im Admin öffnen", url: `${env.APP_URL}/bestellungen/${ctx.order.id}` }
        : undefined,
    ),
  });
}

async function reminder(ctx: Context) {
  const { contract, cycle, quote } = ctx;
  if (!cycle || !quote || quote.total === null) return;
  const date = formatDeliveryDate(cycle.dueAt);
  const amount = formatPrice(quote.total);
  // Ende der Probezeit (S7): eigener Betreff, der neue Preis und das Kündigungsrecht vorn
  const trialEnds = cycle.cycle === 2 && Boolean(contract.terms.trial);
  await toCustomer(
    ctx,
    trialEnds
      ? `Dein Abo bei ${ctx.shop.name}: die Probezeit endet am ${date}`
      : `Dein Abo bei ${ctx.shop.name}: nächste Lieferung am ${date}`,
    trialEnds ? "Deine Probezeit endet bald" : "Bald geht deine nächste Lieferung raus",
    [
      ...(trialEnds
        ? [
            `Deine Probezeit für das Abo ${aboName(ctx)} endet. Ab der nächsten Lieferung am ${date} kostet es ${amount} je Lieferung (mit Versand). Möchtest du nicht weitermachen, kündige bitte vor dem ${date} – dann entsteht dir nichts weiter.`,
          ]
        : [`Am ${date} ist die nächste Lieferung deines Abos ${aboName(ctx)} fällig.`]),
      contract.paymentMode === "charge"
        ? `Wir buchen dann ${amount} über die Zahlungsart ab, die du beim Abschluss hinterlegt hast. Bei SEPA-Lastschrift gilt diese Mail als Vorabankündigung.`
        : `Du bekommst dann eine Rechnung über ${amount}.`,
      ...(quote.priceChanged
        ? [
            "Ab dieser Lieferung gilt der Preis laut deinen Abo-Bedingungen neu (Probezeit oder Staffel) – die Beträge unten sind die neuen.",
          ]
        : []),
      ...(quote.dropped.length > 0
        ? [`Nicht mehr erhältlich und deshalb nicht dabei: ${quote.dropped.join(", ")}.`]
        : []),
      ...(quote.extrasWaiting.length > 0
        ? [
            `Noch nicht vorrätig, kommt mit einer späteren Lieferung: ${quote.extrasWaiting.join(", ")}.`,
          ]
        : []),
      cancelHint(ctx),
    ],
  );
}

async function renewal(ctx: Context) {
  const { contract, order } = ctx;
  if (!order) return;
  const next = contract.nextAt ? formatDeliveryDate(contract.nextAt) : null;
  // Prepaid (S7): schon mit dem Block bezahlt
  const prepaid = order.paymentProvider === "prepaid";
  await toCustomer(
    ctx,
    prepaid
      ? `Dein Abo bei ${ctx.shop.name}: Lieferung ${order.subscriptionCycle} geht raus`
      : `Dein Abo bei ${ctx.shop.name}: Lieferung ${order.subscriptionCycle} ist bezahlt`,
    `Bestellung ${order.number}`,
    [
      prepaid
        ? `Lieferung ${order.subscriptionCycle} deines Abos ${aboName(ctx)} ist schon bezahlt – wir versenden${contract.giftInfo ? ` an ${order.shippingAddress.name}` : ""}.`
        : `Die Zahlung für Lieferung ${order.subscriptionCycle} deines Abos ${aboName(ctx)} ist da – wir versenden.`,
      next
        ? `Die nächste Lieferung folgt am ${next}; ein paar Tage vorher erinnern wir dich.`
        : "Das war die letzte Lieferung dieses Abos.",
      cancelHint(ctx),
    ],
  );
}

async function invoice(ctx: Context) {
  const { order, company } = ctx;
  if (!order) return;
  const bank =
    company?.iban && order.paymentProvider === "prepayment"
      ? [
          [
            `Bitte überweise ${formatPrice(order.total)} an:`,
            `Empfänger: ${company.bankAccountHolder || company.legalName}`,
            `IBAN: ${formatIban(company.iban)}`,
            company.bic ? `BIC: ${company.bic}` : null,
            `Verwendungszweck: Bestellung ${order.number}`,
          ]
            .filter(Boolean)
            .join("\n"),
        ]
      : [];
  await toCustomer(
    ctx,
    `Rechnung zu deinem Abo bei ${ctx.shop.name}: Bestellung ${order.number}`,
    `Bestellung ${order.number}`,
    [
      `Lieferung ${order.subscriptionCycle} deines Abos ${aboName(ctx)} ist fällig.`,
      ...bank,
      ...(ctx.mollie ? ["Oder bezahle bequem online über den Link unten."] : []),
      "Wir versenden, sobald die Zahlung eingegangen ist.",
      cancelHint(ctx),
    ],
    ctx.mollie ? "Jetzt bezahlen" : "Bestellung ansehen",
  );
}

async function invoiceReminder(ctx: Context) {
  const { order } = ctx;
  if (!order || order.status !== "new") return;
  await toCustomer(
    ctx,
    `Zahlungserinnerung: Bestellung ${order.number} bei ${ctx.shop.name}`,
    "Deine Rechnung ist noch offen",
    [
      `Für Lieferung ${order.subscriptionCycle} deines Abos ${aboName(ctx)} ist noch keine Zahlung über ${formatPrice(order.total)} eingegangen. Hat sich das mit deiner Überweisung gekreuzt, ist alles gut.`,
      ctx.company?.iban
        ? `Überweisung an ${ctx.company.bankAccountHolder || ctx.company.legalName}, IBAN ${formatIban(ctx.company.iban)}, Verwendungszweck: Bestellung ${order.number}.`
        : "",
      ctx.mollie ? "Du kannst auch online über den Link unten bezahlen." : "",
      cancelHint(ctx),
    ].filter(Boolean),
    ctx.mollie ? "Jetzt bezahlen" : "Bestellung ansehen",
  );
}

async function paymentFailed(ctx: Context, final: boolean) {
  const { order, cycle, contract } = ctx;
  if (!order) return;
  const lieferung = `Lieferung ${order.subscriptionCycle} deines Abos ${aboName(ctx)}`;
  if (!final) {
    const retry = cycle?.retryAt ? formatDeliveryDate(cycle.retryAt) : null;
    await toCustomer(
      ctx,
      `Dein Abo bei ${ctx.shop.name}: Zahlung hat nicht geklappt`,
      "Zahlung hat nicht geklappt",
      [
        `Die Abbuchung von ${formatPrice(order.total)} für ${lieferung} hat nicht geklappt.`,
        retry
          ? `Wir versuchen es am ${retry} noch einmal. Ist deine Karte abgelaufen oder das Konto gewechselt, aktualisiere vorher deine Zahlungsart: Über den Link unten bezahlst du diese Lieferung, und dein Abo bucht künftig über die neue Zahlungsart ab.`
          : "",
        cancelHint(ctx),
      ].filter(Boolean),
      "Zahlungsart aktualisieren",
    );
    await toMerchant(ctx, `Abo ${contract.number}: Abbuchung fehlgeschlagen`, [
      `Die Abbuchung für Bestellung ${order.number} (Lieferung ${order.subscriptionCycle}) ist fehlgeschlagen${cycle?.lastError ? ` (${cycle.lastError})` : ""}. Versuch ${cycle?.attempts ?? 1}${retry ? `, nächster am ${retry}` : ""}. Die Ware bleibt bis dahin reserviert.`,
    ]);
    return;
  }
  const ended = contract.status === "failed";
  await toCustomer(
    ctx,
    `Dein Abo bei ${ctx.shop.name}: Zahlung endgültig fehlgeschlagen`,
    "Zahlung hat nicht geklappt",
    [
      `Auch der letzte Versuch, ${formatPrice(order.total)} für ${lieferung} abzubuchen, hat nicht geklappt. Wir haben die Lieferung storniert.`,
      ended
        ? "Dein Abo ist damit beendet; es wird nichts weiter abgebucht."
        : "Dein Abo ist pausiert; es wird nichts weiter abgebucht. Antworte einfach auf diese Mail, wenn du weitermachen möchtest.",
      cancelHint(ctx),
    ],
  );
  await toMerchant(ctx, `Abo ${contract.number}: Abbuchung endgültig fehlgeschlagen`, [
    `Alle Versuche für Bestellung ${order.number} (Lieferung ${order.subscriptionCycle}) sind fehlgeschlagen${cycle?.lastError ? ` (${cycle.lastError})` : ""}. Die Bestellung ist storniert, das Abo ${ended ? "beendet" : "pausiert"}.`,
  ]);
}

async function skipped(ctx: Context, reason: string) {
  const { cycle, contract } = ctx;
  const next = contract.nextAt ? formatDeliveryDate(contract.nextAt) : null;
  const when = cycle ? ` am ${formatDeliveryDate(cycle.dueAt)}` : "";
  await toCustomer(
    ctx,
    `Dein Abo bei ${ctx.shop.name}: Lieferung fällt aus`,
    "Diese Lieferung fällt aus",
    [
      `Die Lieferung${when} deines Abos ${aboName(ctx)} können wir leider nicht verschicken: ${reason}. Es wird dafür nichts berechnet.`,
      next ? `Dein Abo läuft weiter, die nächste Lieferung ist am ${next}.` : "",
      cancelHint(ctx),
    ].filter(Boolean),
  );
  await toMerchant(
    ctx,
    `Abo ${contract.number}: Lieferung${when} ausgefallen`,
    [`Grund: ${reason}.`, next ? `Nächster Termin: ${next}.` : ""].filter(Boolean),
  );
}

async function stockWait(ctx: Context) {
  const { cycle, contract } = ctx;
  await toMerchant(ctx, `Abo ${contract.number}: Bestand fehlt`, [
    `Für die Lieferung${cycle ? ` vom ${formatDeliveryDate(cycle.dueAt)}` : ""} fehlt Bestand${cycle?.lastError ? ` (${cycle.lastError.replace(/^Nicht genug Bestand: /, "")})` : ""}. Wir versuchen es täglich erneut, höchstens 7 Tage; danach fällt die Lieferung aus.`,
  ]);
}

async function ended(ctx: Context, reason: string) {
  await toCustomer(ctx, `Dein Abo bei ${ctx.shop.name} ist beendet`, "Dein Abo ist beendet", [
    `Dein Abo ${aboName(ctx)} ist beendet: ${reason}. Es folgen keine Lieferungen und keine Abbuchungen mehr.`,
  ]);
  await toMerchant(ctx, `Abo ${ctx.contract.number} beendet`, [`Grund: ${reason}.`]);
}

/** Positionen ohne Preise, z. B. für die Geschenkmail */
function itemList(ctx: Context): string {
  const items = ctx.quote ? [...ctx.quote.lines] : [];
  return items.map((l) => `${l.quantity} × ${l.title}${l.label ? ` (${l.label})` : ""}`).join(", ");
}

/**
 * Geschenk-Abo (S7): Mail an den Beschenkten – ohne Preise, mit Gruß und den Terminen. Der
 * Schenkende bekommt die üblichen Mails.
 */
async function gift(ctx: Context) {
  const { contract } = ctx;
  const info = contract.giftInfo;
  if (!info?.recipientEmail || !contract.terms.prepaid) return;
  const name = contract.shippingAddress.name;
  const mail = customize(ctx, {
    subject: `${info.from} schenkt dir ein Abo bei ${ctx.shop.name}`,
    heading: `Ein Geschenk für dich, ${name}`,
    paragraphs: [
      `${info.from} hat dir ein Abo bei ${ctx.shop.name} geschenkt: ${contract.terms.prepaid.deliveries} Lieferungen ${describeSchedule(contract.terms)}${itemList(ctx) ? ` mit ${itemList(ctx)}` : ""}.`,
      ...(info.message ? [`${info.from} schreibt dir:\n„${info.message}“`] : []),
      `Die erste Lieferung kommt bald${contract.nextAt ? `, die zweite am ${formatDeliveryDate(contract.nextAt)}` : ""}. Alles ist bezahlt – für dich entstehen keine Kosten, und das Abo endet von selbst.`,
    ],
  });
  await ctx.send({
    to: info.recipientEmail,
    fromName: ctx.shop.name,
    replyTo: ctx.company?.email ?? undefined,
    subject: mail.subject,
    ...render(mail.heading, mail.paragraphs, []),
  });
}

/**
 * Prepaid (S7): noch eine bezahlte Lieferung. „Endet“: Hinweis aufs Ende und aufs Verlängern im
 * Portal; „läuft weiter“: ab wann und wie viel je Lieferung abgebucht wird – mit Kündigungsrecht.
 */
async function prepaidEnding(ctx: Context) {
  const { contract, afterPrepaid } = ctx;
  const prepaid = contract.terms.prepaid;
  if (!prepaid || !afterPrepaid || afterPrepaid.total === null) return;
  const last = contract.nextAt ? formatDeliveryDate(contract.nextAt) : null;
  const end = prepaid.after === "end";
  const portal = `${shopUrl(ctx.shop.slug)}/abo/${contract.number}`;
  const mail = customize(ctx, {
    subject: `Dein Abo bei ${ctx.shop.name}: ${end ? "die letzte Lieferung kommt" : "bald wieder je Lieferung"}`,
    heading: end ? "Die letzte bezahlte Lieferung kommt" : "Dein Prepaid-Abo geht weiter",
    paragraphs: [
      `${last ? `Am ${last} kommt` : "Als Nächstes kommt"} die letzte der bezahlten Lieferungen deines Abos ${aboName(ctx)}.`,
      end
        ? `Danach endet das Abo von selbst. Möchtest du weitermachen, kaufe im Kundenportal ${prepaid.deliveries} weitere Lieferungen für ${formatPrice(afterPrepaid.total)} (mit Versand) – vor dem ${last ?? "nächsten Termin"}, dann geht es ohne Pause weiter.`
        : `Danach läuft es weiter wie vereinbart: je Lieferung ${formatPrice(afterPrepaid.total)} (mit Versand), ${contract.paymentMode === "charge" ? "abgebucht über die Zahlungsart, die du beim Abschluss hinterlegt hast" : "per Rechnung"}. Möchtest du das nicht, kündige bitte vor dem ${last ?? "nächsten Termin"}. Im Kundenportal kannst du stattdessen auch wieder ${prepaid.deliveries} Lieferungen am Stück kaufen.`,
      cancelHint(ctx),
    ],
  });
  await ctx.send({
    to: contract.email,
    fromName: ctx.shop.name,
    replyTo: ctx.company?.email ?? undefined,
    subject: mail.subject,
    ...render(mail.heading, mail.paragraphs, [], {
      label: end ? "Abo verlängern" : "Abo verwalten",
      url: portal,
    }),
  });
}

async function changed(
  ctx: Context,
  change: string,
  notifyMerchant: boolean,
  by: "customer" | "merchant",
) {
  await toCustomer(ctx, `Dein Abo bei ${ctx.shop.name} wurde geändert`, "Änderung an deinem Abo", [
    by === "merchant"
      ? `${ctx.shop.name} hat dein Abo ${aboName(ctx)} geändert:`
      : `Du hast dein Abo ${aboName(ctx)} geändert:`,
    change,
    cancelHint(ctx),
  ]);
  if (notifyMerchant) {
    await toMerchant(ctx, `Abo ${ctx.contract.number}: vom Kunden geändert`, [change]);
  }
}

/**
 * Abo von Hand angelegt (S5): Begrüßung mit Inhalt und erstem Termin; mit Link (7 Tage) zum
 * Hinterlegen der Zahlungsart – bis dahin kommt zu jeder Lieferung eine Rechnung.
 */
async function welcome(ctx: Context, token: string | undefined) {
  const { contract } = ctx;
  const link = token
    ? `${shopUrl(ctx.shop.slug)}/abo/anmelden/${token}?weiter=${encodeURIComponent(`/abo/${contract.number}`)}`
    : null;
  await toCustomer(ctx, `Dein Abo bei ${ctx.shop.name}`, "Willkommen in deinem Abo", [
    `Wir haben für dich das Abo ${aboName(ctx)} angelegt. Die erste Lieferung kommt am ${contract.nextAt ? formatDeliveryDate(contract.nextAt) : "vereinbarten Termin"}.`,
    link
      ? `Bitte hinterlege deine Zahlungsart, dann buchen wir die Lieferungen automatisch ab: ${link} (gilt 7 Tage). Dafür zahlst du bei Mollie einmal 0,01 €, den wir sofort zurückerstatten. Bis dahin bekommst du zu jeder Lieferung eine Rechnung.`
      : "Zu jeder Lieferung bekommst du eine Rechnung mit unserer Bankverbindung.",
    cancelHint(ctx),
  ]);
}

/**
 * Abo umgezogen (S9): Hinweis, dass das Abo jetzt über den Shop läuft – Termin und Inhalt bleiben.
 * Ohne übernommenes Mollie-Mandat mit Link (7 Tage), um die Zahlungsart zu hinterlegen; bis dahin
 * kommt zu jeder Lieferung eine Rechnung.
 */
async function migrated(ctx: Context, token: string | undefined) {
  const { contract } = ctx;
  const link = token
    ? `${shopUrl(ctx.shop.slug)}/abo/anmelden/${token}?weiter=${encodeURIComponent(`/abo/${contract.number}`)}`
    : null;
  const next = contract.nextAt ? formatDeliveryDate(contract.nextAt) : null;
  await toCustomer(
    ctx,
    `Dein Abo bei ${ctx.shop.name} ist umgezogen`,
    "Dein Abo ist umgezogen",
    [
      `Dein Abo ${aboName(ctx)} läuft ab jetzt direkt über unseren Shop. Inhalt und Rhythmus bleiben, wie sie sind${next ? ` – die nächste Lieferung kommt am ${next}` : ""}.`,
      `${contract.status === "paused" ? "Dein Abo ist weiterhin pausiert. " : ""}${
        contract.paymentMode === "charge"
          ? "Die Zahlung läuft weiter wie bisher über die hinterlegte Zahlungsart – du musst nichts tun."
          : link
            ? "Bitte hinterlege einmal deine Zahlungsart, dann buchen wir die Lieferungen wie gewohnt automatisch ab. Dafür zahlst du bei Mollie einmal 0,01 €, den wir sofort zurückerstatten. Der Link gilt 7 Tage; bis dahin bekommst du zu jeder Lieferung eine Rechnung."
            : "Zu jeder Lieferung bekommst du eine Rechnung. Deine Zahlungsart kannst du jederzeit unter „Mein Abo“ im Shop hinterlegen."
      }`,
      cancelHint(ctx),
    ],
    undefined,
    link ? { label: "Zahlungsart hinterlegen", url: link } : undefined,
  );
}

/**
 * Preiserhöhung angekündigt (S5): alter und neuer Grundpreis, Stichtag, Kündigungsrecht. Geht
 * mindestens 4 Wochen vor der ersten teureren Lieferung raus.
 */
async function priceNotice(
  ctx: Context,
  mail: { item: string; oldPrice: number; newPrice: number; from: string },
) {
  const from = formatDeliveryDate(new Date(mail.from));
  await toCustomer(
    ctx,
    `Dein Abo bei ${ctx.shop.name}: neuer Preis ab ${from}`,
    "Neuer Preis für dein Abo",
    [
      `Für ${mail.item} in deinem Abo ${aboName(ctx)} ändert sich der Grundpreis von ${formatPrice(mail.oldPrice)} auf ${formatPrice(mail.newPrice)} – vor deinem Abo-Rabatt.`,
      `Der neue Preis gilt ab der ersten Lieferung am oder nach dem ${from}. Bis dahin bleibt alles wie bisher.`,
      "Bist du nicht einverstanden, kannst du dein Abo bis dahin jederzeit kündigen – die teurere Lieferung bekommst du dann nicht.",
      cancelHint(ctx),
    ],
  );
}

/** Anmeldelink-Mail; Vorlage des Händlers kennt hier nur {shop} */
function portalLinkMail(
  shop: { name: string },
  url: string,
  template: MailTemplateText | null,
  /** Aus der Kasse für Kauf auf Rechnung (O2): eigener Text, nicht die Abo-Vorlage */
  checkout = false,
): Pick<Mail, "subject" | "html" | "text"> {
  if (checkout) {
    return {
      subject: `Dein Anmeldelink bei ${shop.name}`,
      ...render(
        "Dein Anmeldelink",
        [
          `Mit diesem Link meldest du dich bei ${shop.name} an und kannst in der Kasse auf Rechnung bestellen. Er gilt 30 Minuten und nur einmal.`,
          "Hast du den Link nicht angefordert, kannst du diese Mail einfach ignorieren.",
        ],
        [],
        { label: "Jetzt anmelden", url },
      ),
    };
  }
  const mail = applyMailTemplate(
    {
      subject: `Dein Anmeldelink für deine Abos bei ${shop.name}`,
      heading: "Dein Anmeldelink",
      paragraphs: [
        `Mit diesem Link meldest du dich bei ${shop.name} an und kannst deine Abos verwalten. Er gilt 30 Minuten und nur einmal.`,
        "Hast du den Link nicht angefordert, kannst du diese Mail einfach ignorieren.",
      ],
    },
    template,
    { shop: shop.name },
  );
  return {
    subject: mail.subject,
    ...render(mail.heading, mail.paragraphs, [], { label: "Jetzt anmelden", url }),
  };
}

/**
 * Anmeldelink fürs Kundenportal (S4). Der Link steht nur im Job, bis die Mail raus ist – danach
 * wird er aus dem Job gelöscht; in der Datenbank bleibt nur sein Hash.
 */
async function sendPortalLink(job: ClaimedJob): Promise<void> {
  const { email, token, next } = job.payload as { email: string; token?: string; next?: string };
  const data = await withTenant(db, job.tenantId, async (tx) => ({
    shop: (await tx.select().from(schema.shops).limit(1))[0],
    company: (await tx.select().from(schema.companyProfiles).limit(1))[0] ?? null,
    template: await getMailTemplate(tx, "subscription_portal_link"),
  }));
  if (token && data.shop) {
    // Rückweg (S8): die Storefront nimmt nur eigene Pfade an
    const url = `${shopUrl(data.shop.slug)}/abo/anmelden/${token}${next ? `?weiter=${encodeURIComponent(next)}` : ""}`;
    await sendMail({
      to: email,
      fromName: data.shop.name,
      replyTo: data.company?.email ?? undefined,
      ...portalLinkMail(data.shop, url, data.template, next === "/kasse"),
    });
  }
  await withTenant(db, job.tenantId, async (tx) => {
    await tx
      .update(schema.jobs)
      .set({ payload: sql`${schema.jobs.payload} - 'token'` })
      .where(eq(schema.jobs.id, job.id));
    await finishJob(tx, job.id, {
      status: "done",
      result: token ? { template: "subscription_portal_link" } : { skipped: "ohne Link" },
    });
  });
}

type ContractMail = Exclude<
  SubscriptionMail,
  { template: "subscription_cancellation_decided" | "subscription_portal_link" }
>;

/** Eine Abo-Mail bauen und über ctx.send ausliefern – für den Versand und die Vorschau */
async function runMail(ctx: Context, mail: ContractMail): Promise<void> {
  switch (mail.template) {
    case "subscription_reminder":
      return reminder(ctx);
    case "subscription_renewal":
      return renewal(ctx);
    case "subscription_invoice":
      return invoice(ctx);
    case "subscription_payment_failed":
      return paymentFailed(ctx, mail.final);
    case "subscription_changed":
      return changed(ctx, mail.change, mail.notifyMerchant, mail.by ?? "customer");
    case "subscription_welcome":
      return welcome(ctx, mail.token);
    case "subscription_migrated":
      return migrated(ctx, mail.token);
    case "subscription_price_notice":
      return priceNotice(ctx, mail);
    case "subscription_invoice_reminder":
      return invoiceReminder(ctx);
    case "subscription_skipped":
      return skipped(ctx, mail.reason);
    case "subscription_stock_wait":
      return stockWait(ctx);
    case "subscription_ended":
      return ended(ctx, mail.reason);
    case "subscription_gift":
      return gift(ctx);
    case "subscription_prepaid_ending":
      return prepaidEnding(ctx);
  }
}

/** Hat die Mail eine bearbeitbare Vorlage? (Händler-Mails wie „Bestand fehlt“ nicht) */
const templateKey = (template: string): MailTemplateKey | null =>
  isMailTemplateKey(template) ? template : null;

export async function sendSubscriptionMail(job: ClaimedJob): Promise<void> {
  if (job.payload.template === "subscription_portal_link") return sendPortalLink(job);
  // Entscheidung über eine Kündigung läuft über die Kündigungs-Mails (cancellation-mail.ts)
  const mail = job.payload as unknown as ContractMail;
  const ref =
    "orderId" in mail
      ? { orderId: mail.orderId }
      : {
          contractId: mail.contractId,
          ...("cycle" in mail ? { cycle: mail.cycle } : {}),
        };
  const key = templateKey(mail.template);
  const ctx = await withTenant(db, job.tenantId, async (tx) => {
    const base = await getSubscriptionMailContext(tx, ref);
    if (!base) return null;
    const template = key ? await getMailTemplate(tx, key) : null;
    // Ohne Vorlage (Händler-Mails) gilt der Schlüssel nur für die Platzhalter
    return { ...base, key: key ?? "subscription_changed", template, send: sendMail } as Context;
  });
  if (ctx) await runMail(ctx, mail);
  await withTenant(db, job.tenantId, async (tx) => {
    // Anmeldelinks stehen nur bis zum Versand im Job (wie beim Anmeldelink)
    if ("token" in mail && mail.token) {
      await tx
        .update(schema.jobs)
        .set({ payload: sql`${schema.jobs.payload} - 'token'` })
        .where(eq(schema.jobs.id, job.id));
    }
    await finishJob(tx, job.id, {
      status: "done",
      result: ctx ? { template: mail.template } : { skipped: "Abo gelöscht" },
    });
  });
}

export type MailPreview = { subject: string; html: string } | { error: string };

const ORDER_MAILS: MailTemplateKey[] = [
  "subscription_renewal",
  "subscription_invoice",
  "subscription_invoice_reminder",
  "subscription_payment_failed",
];

const DAY = 24 * 60 * 60 * 1000;

/**
 * Vorschau einer Abo-Mail im Admin (S9) mit den eingegebenen Texten – gebaut wie beim Versand,
 * aus dem neuesten Abo bzw. der neuesten Abo-Bestellung der Firma. Wo eine Mail besondere
 * Umstände braucht (Geschenk, Prepaid, offene Rechnung), setzt die Vorschau Beispielwerte ein.
 * Gesendet wird nichts – außer `send` ist angegeben (Testmail).
 */
export async function previewSubscriptionMail(
  tenantId: string,
  key: MailTemplateKey,
  template: MailTemplateText | null,
  send?: { to: string },
): Promise<MailPreview> {
  if (key === "subscription_portal_link") {
    const shop = await withTenant(
      db,
      tenantId,
      async (tx) => (await tx.select().from(schema.shops).limit(1))[0],
    );
    if (!shop) return { error: "Diese Firma hat noch keinen Shop." };
    const mail = portalLinkMail(shop, `${shopUrl(shop.slug)}/abo/anmelden/beispiel`, template);
    if (send) await sendMail({ to: send.to, fromName: shop.name, ...mail });
    return { subject: mail.subject, html: mail.html };
  }
  const needsOrder = ORDER_MAILS.includes(key);
  const base = await withTenant(db, tenantId, async (tx) => {
    if (needsOrder) {
      const [order] = await tx
        .select({ id: schema.orders.id })
        .from(schema.orders)
        .where(sql`${schema.orders.subscriptionContractId} is not null`)
        .orderBy(sql`${schema.orders.createdAt} desc`)
        .limit(1);
      return order ? getSubscriptionMailContext(tx, { orderId: order.id }) : null;
    }
    const [contract] = await tx
      .select({ id: schema.subscriptionContracts.id })
      .from(schema.subscriptionContracts)
      .orderBy(
        sql`${schema.subscriptionContracts.status} in ('active', 'paused', 'cancelled') desc`,
        sql`${schema.subscriptionContracts.createdAt} desc`,
      )
      .limit(1);
    return contract ? getSubscriptionMailContext(tx, { contractId: contract.id }) : null;
  });
  if (!base) {
    return {
      error: needsOrder
        ? "Für die Vorschau braucht es eine Bestellung aus einem Abo – zum Beispiel aus den Demo-Abos unter Abos."
        : "Für die Vorschau braucht es ein Abo – unter Abos lassen sich Demo-Abos anlegen.",
    };
  }
  const captured: Mail[] = [];
  const contract = { ...base.contract };
  // Beispielumstände, damit jede Mail etwas zeigt
  if (key === "subscription_gift") {
    contract.giftInfo ??= {
      from: "Max Muster",
      recipientEmail: "beschenkt@example.com",
      message: "Viel Freude damit!",
    };
  }
  if (key === "subscription_migrated") {
    contract.status = "active";
    contract.paymentMode = "invoice";
  }
  if (key === "subscription_gift" || key === "subscription_prepaid_ending") {
    contract.terms = {
      ...contract.terms,
      prepaid: contract.terms.prepaid ?? { deliveries: 3, after: "end" },
    };
  }
  const due = contract.nextAt ?? new Date(Date.now() + 3 * DAY);
  const ctx: Context = {
    ...base,
    contract,
    test: true,
    order:
      key === "subscription_invoice_reminder" && base.order
        ? { ...base.order, status: "new" }
        : base.order,
    cycle:
      key === "subscription_reminder" && !base.cycle
        ? ({ cycle: contract.deliveries + 1, dueAt: due, retryAt: null } as Context["cycle"])
        : base.cycle,
    afterPrepaid:
      key === "subscription_prepaid_ending" ? (base.afterPrepaid ?? base.quote) : base.afterPrepaid,
    key,
    template,
    send: async (mail) => {
      captured.push(mail);
    },
  };
  const samples: Record<Exclude<MailTemplateKey, "subscription_portal_link">, ContractMail> = {
    subscription_welcome: { template: "subscription_welcome", contractId: contract.id },
    subscription_migrated: {
      template: "subscription_migrated",
      contractId: contract.id,
      token: "beispiel",
    },
    subscription_reminder: { template: "subscription_reminder", contractId: contract.id, cycle: 0 },
    subscription_renewal: { template: "subscription_renewal", orderId: "" },
    subscription_invoice: { template: "subscription_invoice", orderId: "" },
    subscription_invoice_reminder: { template: "subscription_invoice_reminder", orderId: "" },
    subscription_payment_failed: {
      template: "subscription_payment_failed",
      orderId: "",
      final: false,
    },
    subscription_skipped: {
      template: "subscription_skipped",
      contractId: contract.id,
      cycle: 0,
      reason: "der Artikel ist gerade nicht vorrätig",
    },
    subscription_changed: {
      template: "subscription_changed",
      contractId: contract.id,
      change: "Intervall: jetzt alle 4 Wochen statt alle 2 Wochen.",
      notifyMerchant: false,
      by: "customer",
    },
    subscription_price_notice: {
      template: "subscription_price_notice",
      contractId: contract.id,
      item: "Beispielartikel",
      oldPrice: 1890,
      newPrice: 1990,
      from: new Date(Date.now() + 35 * DAY).toISOString(),
    },
    subscription_prepaid_ending: {
      template: "subscription_prepaid_ending",
      contractId: contract.id,
    },
    subscription_gift: { template: "subscription_gift", contractId: contract.id },
    subscription_ended: {
      template: "subscription_ended",
      contractId: contract.id,
      reason: "die vereinbarte Laufzeit ist erreicht",
    },
  };
  await runMail(ctx, samples[key]);
  // Die erste Mail geht an den Kunden; Mails an dich (Händler) zeigt die Vorschau nicht
  const mail = captured[0];
  if (!mail) return { error: "Diese Mail lässt sich mit dem neuesten Abo nicht zeigen." };
  if (send) await sendMail({ ...mail, to: send.to });
  return { subject: mail.subject, html: mail.html };
}

/** Gehört der Mail-Job zu den Abo-Mails dieses Moduls? */
export function isSubscriptionMail(payload: Record<string, unknown>): boolean {
  return (
    typeof payload.template === "string" &&
    payload.template.startsWith("subscription_") &&
    payload.template !== "subscription_started"
  );
}
