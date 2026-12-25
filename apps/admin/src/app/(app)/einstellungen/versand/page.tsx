import type { Metadata } from "next";
import {
  formatPrice,
  getDeliveryNoteSettings,
  getShippingAccount,
  getSubscriptionSettings,
  listShippingZones,
  schema,
  SHIPPING_COUNTRIES,
  withTenant,
} from "@wawisys/db";
import { Alert, Card } from "@wawisys/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requirePermission } from "@/lib/session";
import { DHL_PRODUCT_CODES, DHL_PRODUCTS, splitStreet } from "@/lib/dhl";
import { SendcloudError, type SenderAddress } from "@/lib/sendcloud";
import { dhlOptionsFor, sendcloudFor, zoneOptions } from "@/lib/shipping";
import { deleteZoneAction, disconnectDhlAction, disconnectSendcloudAction } from "./actions";
import {
  ConnectSendcloudForm,
  DhlForm,
  type DhlFormValues,
  SendcloudSettingsForm,
  ZoneShippingOptionForm,
} from "./sendcloud-forms";
import { DeliveryNoteForm } from "./delivery-note-form";
import { ZoneForm } from "./zone-form";

export const metadata: Metadata = { title: "Versand" };

const countryName = (code: string) =>
  SHIPPING_COUNTRIES[code as keyof typeof SHIPPING_COUNTRIES] ?? code;

export default async function ShippingPage() {
  const { tenant } = await requirePermission("settings:write");
  const { zones, subscriptions, account, dhl, company, deliveryNote } = await withTenant(
    db,
    tenant.tenantId,
    async (tx) => ({
      zones: await listShippingZones(tx),
      subscriptions: (await getSubscriptionSettings(tx)).enabled,
      account: await getShippingAccount(tx),
      dhl: await getShippingAccount(tx, "dhl"),
      company: (await tx.select().from(schema.companyProfiles))[0] ?? null,
      deliveryNote: await getDeliveryNoteSettings(tx),
    }),
  );
  // DHL direkt (P1b): Werte fürs Formular, Absender aus dem Firmenprofil vorgeschlagen
  const companyStreet = splitStreet(company?.street ?? "");
  const dhlValues: DhlFormValues = {
    connected: !!dhl,
    username: dhl?.publicKey ?? "",
    sandbox: dhl ? dhl.sandbox : true,
    billing: dhl?.billingNumbers ?? {},
    sender: dhl?.sender
      ? {
          ...dhl.sender,
        }
      : {
          name: company?.legalName ?? "",
          street: companyStreet.street,
          houseNumber: companyStreet.houseNumber,
          postalCode: company?.postalCode ?? "",
          city: company?.city ?? "",
          email: company?.email ?? "",
          phone: company?.phone ?? "",
        },
    labelFormat: dhl?.labelFormat ?? "a4",
    packagingWeight: dhl?.packagingWeight ?? 0,
    defaultWeight: dhl?.defaultWeight ?? 500,
  };
  const allTaken = zones.flatMap((z) => z.countries);
  // Sendcloud live fragen: Absender und Versandarten je Zone (erstes Land der Zone)
  let senders: SenderAddress[] = [];
  const options = new Map<string, { code: string; label: string }[]>();
  let sendcloudError: string | null = null;
  if (account) {
    try {
      senders = await sendcloudFor(account).senderAddresses();
      for (const zone of zones)
        options.set(
          zone.id,
          (await zoneOptions(account, zone.countries[0] ?? "DE")).map((o) => ({
            code: o.code,
            label: `${o.carrier} – ${o.name}`,
          })),
        );
    } catch (error) {
      if (!(error instanceof SendcloudError)) throw error;
      sendcloudError = error.message;
    }
  }
  return (
    <>
      <PageHeader title="Versand" />
      <div className="space-y-6">
        <p className="text-sm text-muted">
          Je Zone eine Pauschale und optional eine Schwelle für kostenlosen Versand. Im Warenkorb
          wählen Kunden das Lieferland; in Länder ohne Zone wird nicht versendet.
        </p>
        <Card className="space-y-4">
          <div>
            <h2 className="font-medium">Lieferschein</h2>
            <p className="text-sm text-muted">
              Ohne Preise, eine Seite je Sendung. Bei Teillieferungen steht darauf, was noch folgt.
            </p>
          </div>
          <DeliveryNoteForm settings={deliveryNote} />
        </Card>
        <Card className="space-y-4">
          <div>
            <h2 className="font-medium">Versandetiketten mit Sendcloud</h2>
            <p className="text-sm text-muted">
              Ein Sendcloud-Konto für DHL, DPD, Hermes, GLS, UPS und weitere – das Etikett entsteht
              dann direkt in der Bestellung. Die Schlüssel findest du in Sendcloud unter
              Einstellungen → Integrationen → Sendcloud API.
            </p>
          </div>
          {account ? (
            <>
              <p className="text-sm">
                Verbunden · Secret Key endet auf{" "}
                <span className="font-mono">…{account.keyHint}</span>
              </p>
              {sendcloudError ? <Alert tone="danger">{sendcloudError}</Alert> : null}
              <SendcloudSettingsForm
                senders={senders}
                senderAddressId={account.senderAddressId}
                labelFormat={account.labelFormat}
                packagingWeight={account.packagingWeight}
                defaultWeight={account.defaultWeight}
              />
              <div className="space-y-1 rounded-control bg-surface-2 p-3 text-sm">
                <p className="font-medium">Zustellstatus (optional)</p>
                <p className="text-muted">
                  In Sendcloud unter Einstellungen → Integrationen → Sendcloud API „Webhook feedback
                  enabled“ anhaken und diese Adresse als „Webhook url“ eintragen – dann zeigt jede
                  Bestellung, wann das Paket zugestellt ist:
                </p>
                <p className="break-all font-mono text-xs">{`${env.APP_URL}/api/sendcloud/webhook/${tenant.tenantId}`}</p>
              </div>
              <details>
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand">
                  Schlüssel ändern oder trennen
                </summary>
                <div className="space-y-4 pt-2">
                  <ConnectSendcloudForm connected />
                  <form action={disconnectSendcloudAction}>
                    <ConfirmButton
                      variant="ghost"
                      className="text-danger"
                      question="Sendcloud trennen? Etiketten lassen sich dann nicht mehr erstellen."
                    >
                      Sendcloud trennen
                    </ConfirmButton>
                  </form>
                </div>
              </details>
            </>
          ) : (
            <ConnectSendcloudForm connected={false} />
          )}
        </Card>
        <Card className="space-y-4">
          <div>
            <h2 className="font-medium">DHL Geschäftskunden direkt</h2>
            <p className="text-sm text-muted">
              Etiketten direkt bei DHL – mit deinem eigenen DHL-Vertrag, ohne Sendcloud. Den
              Systembenutzer legst du im DHL-Geschäftskundenportal an, die Abrechnungsnummern stehen
              in deinem Vertrag.
            </p>
          </div>
          {!env.DHL_API_KEY ? (
            <Alert tone="info">
              DHL direkt wird für wawisys gerade bei DHL freigeschaltet und steht danach hier zur
              Verfügung.
            </Alert>
          ) : (
            <>
              {dhl ? (
                <p className="text-sm">
                  Verbunden als <span className="font-mono">{dhl.publicKey}</span>
                  {dhl.sandbox ? " · Testmodus" : ""}
                </p>
              ) : null}
              <DhlForm
                values={dhlValues}
                products={DHL_PRODUCT_CODES.map((p) => ({ code: p, label: DHL_PRODUCTS[p].label }))}
              />
              {dhl ? (
                <form action={disconnectDhlAction}>
                  <ConfirmButton
                    variant="ghost"
                    className="text-danger"
                    question="DHL trennen? Etiketten über DHL direkt lassen sich dann nicht mehr erstellen."
                  >
                    DHL trennen
                  </ConfirmButton>
                </form>
              ) : null}
            </>
          )}
        </Card>
        {zones.map((zone) => (
          <Card key={zone.id} className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-medium">{zone.name}</h2>
              <p className="text-sm text-muted">
                {zone.countries.map(countryName).join(", ")} · {formatPrice(zone.price)}
                {zone.freeFrom !== null
                  ? ` · ab ${formatPrice(zone.freeFrom)} kostenlos`
                  : ""} · {zone.deliveryTime}
                {subscriptions && zone.subscriptionPrice !== null
                  ? ` · im Abo ${formatPrice(zone.subscriptionPrice)}`
                  : ""}
              </p>
            </div>
            <ZoneForm
              zone={{
                id: zone.id,
                name: zone.name,
                countries: zone.countries,
                price: zone.price,
                freeFrom: zone.freeFrom,
                deliveryTime: zone.deliveryTime,
                subscriptionPrice: zone.subscriptionPrice,
              }}
              taken={allTaken.filter((c) => !zone.countries.includes(c))}
              showSubscription={subscriptions}
            />
            {(account && !sendcloudError) || dhl ? (
              <ZoneShippingOptionForm
                zoneId={zone.id}
                current={zone.shippingOptionCode}
                options={[
                  ...(dhl
                    ? dhlOptionsFor(dhl, zone.countries[0] ?? "DE").map((o) => ({
                        code: o.code,
                        label: o.name,
                      }))
                    : []),
                  ...(options.get(zone.id) ?? []),
                ]}
              />
            ) : null}
            <form action={deleteZoneAction}>
              <input type="hidden" name="id" value={zone.id} />
              <ConfirmButton
                variant="ghost"
                className="text-danger"
                question={`Zone „${zone.name}“ löschen? In diese Länder wird dann nicht mehr versendet.`}
              >
                Zone löschen
              </ConfirmButton>
            </form>
          </Card>
        ))}
        <Card className="space-y-4">
          <h2 className="font-medium">Neue Zone</h2>
          <ZoneForm taken={allTaken} showSubscription={subscriptions} />
        </Card>
      </div>
    </>
  );
}
