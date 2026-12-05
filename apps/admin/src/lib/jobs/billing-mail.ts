import {
  billingMailContext,
  finishJob,
  withTenant,
  type BillingMail,
  type ClaimedJob,
} from "@wawisys/db";
import { TARIFF_PATH } from "../billing";
import { db } from "../db";
import { env } from "../env";
import { buttonMail, sendMail } from "../mail";

/*
 * Mails rund um den Tarif an den Inhaber (Sprint T2): Bestellgrenze überschritten, Zahlung offen
 * (Tag 1, 14, 25), Shop geschlossen. Eingereiht von placeOrder bzw. runBillingChecks.
 */

const NOTICE: Record<1 | 2 | 3, string> = {
  1: "PayPal konnte den Beitrag für deinen wawisys-Tarif nicht abbuchen.",
  2: "Die Zahlung für deinen wawisys-Tarif ist seit zwei Wochen offen.",
  3: "Letzte Erinnerung: Die Zahlung für deinen wawisys-Tarif ist weiterhin offen.",
};

function compose(mail: BillingMail, company: string) {
  const url = `${env.APP_URL}${TARIFF_PATH}`;
  switch (mail.template) {
    case "order_limit":
      return {
        subject: `${company}: mehr als ${mail.limit} Bestellungen in diesem Monat`,
        ...buttonMail({
          heading: "Dein Shop wächst",
          intro: `Im Tarif Start sind ${mail.limit} Bestellungen im Monat enthalten – diesen Monat sind es schon mehr. Keine Sorge: Alle Bestellungen gehen weiter durch, wir lehnen keine ab.`,
          button: "Tarif Shop ansehen",
          url,
          outro:
            "Im Tarif Shop gibt es keine Grenze für Bestellungen und Artikel. Ein Wechsel gilt sofort, der Rest deines bisherigen Beitrags wird anteilig erstattet.",
        }),
      };
    case "payment_failed":
      return {
        subject: `${company}: Zahlung für deinen wawisys-Tarif offen`,
        ...buttonMail({
          heading: "Zahlung offen",
          intro: `${NOTICE[mail.notice]} Bitte prüfe deine Zahlungsquelle in deinem PayPal-Konto. Bleibt die Zahlung bis zum ${mail.deadline} offen, schließen wir deinen Shop – deine Daten bleiben erhalten.`,
          button: "Abo-Tarif öffnen",
          url,
          outro: "Sobald PayPal den Beitrag abbuchen konnte, ist alles wieder in Ordnung.",
        }),
      };
    case "shop_closed":
      return {
        subject: `${company}: dein Shop ist geschlossen`,
        ...buttonMail({
          heading: "Dein Shop ist geschlossen",
          intro:
            mail.reason === "payment"
              ? "Die Zahlung für deinen wawisys-Tarif ist ausgeblieben. Deshalb ist dein Shop jetzt geschlossen. Deine Daten – Artikel, Kunden, Bestellungen – bleiben erhalten."
              : "Dein wawisys-Abo ist abgelaufen. Deshalb ist dein Shop jetzt geschlossen. Deine Daten – Artikel, Kunden, Bestellungen – bleiben erhalten.",
          button: "Tarif wählen",
          url,
          outro:
            "Mit einem neuen Abo kannst du den Shop unter Einstellungen → Shop eröffnen sofort wieder öffnen.",
        }),
      };
  }
}

export async function sendBillingMail(job: ClaimedJob): Promise<void> {
  const mail = job.payload as BillingMail;
  const ctx = await withTenant(db, job.tenantId, (tx) => billingMailContext(tx));
  if (ctx.owner) {
    await sendMail({ to: ctx.owner.email, ...compose(mail, ctx.companyName) });
  }
  await withTenant(db, job.tenantId, (tx) =>
    finishJob(tx, job.id, {
      status: "done",
      result: ctx.owner ? { template: mail.template } : { skipped: "Kein Inhaber" },
    }),
  );
}
