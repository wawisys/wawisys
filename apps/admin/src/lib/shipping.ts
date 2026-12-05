import type { ShippingAccount } from "@wawisys/db";
import {
  DHL_PRODUCTS,
  DHL_SANDBOX,
  DhlClient,
  dhlOptionCode,
  dhlProductsFor,
  type DhlProduct,
} from "./dhl";
import { open } from "./secret-box";
import { SendcloudClient } from "./sendcloud";

/** Sendcloud-Client mit den (entschlüsselten) Schlüsseln des Händlers */
export function sendcloudFor(
  account: Pick<ShippingAccount, "tenantId" | "publicKey" | "secretEncrypted">,
) {
  return new SendcloudClient(
    account.publicKey,
    open(account.secretEncrypted, "shipping_accounts.secret_encrypted", account.tenantId),
  );
}

/**
 * Versandarten für eine Zone (ab Absenderland, bis zum ersten Land der Zone, mit dem
 * Standardgewicht). Das Absenderland ist vorerst Deutschland.
 */
export function zoneOptions(
  account: Pick<ShippingAccount, "tenantId" | "publicKey" | "secretEncrypted" | "defaultWeight">,
  toCountry: string,
) {
  return sendcloudFor(account).shippingOptions({
    fromCountry: "DE",
    toCountry,
    weightGrams: account.defaultWeight,
  });
}

/** DHL-Client für den Zugang des Händlers; im Testmodus mit den Sandbox-Zugangsdaten von DHL */
export function dhlFor(
  account: Pick<ShippingAccount, "tenantId" | "publicKey" | "secretEncrypted" | "sandbox">,
) {
  return account.sandbox
    ? new DhlClient({ ...DHL_SANDBOX, sandbox: true })
    : new DhlClient({
        username: account.publicKey,
        password: open(
          account.secretEncrypted,
          "shipping_accounts.secret_encrypted",
          account.tenantId,
        ),
        sandbox: false,
      });
}

/** Abrechnungsnummer für ein Produkt – im Testmodus die der Sandbox */
export function dhlBillingNumber(
  account: Pick<ShippingAccount, "billingNumbers" | "sandbox">,
  product: DhlProduct,
): string | null {
  return account.sandbox
    ? DHL_SANDBOX.billingNumber(product)
    : (account.billingNumbers[product] ?? null);
}

/** DHL-Produkte, die für ein Lieferland gebucht sind (mit Abrechnungsnummer) */
export function dhlOptionsFor(
  account: Pick<ShippingAccount, "billingNumbers" | "sandbox">,
  country: string,
): { code: string; name: string; product: DhlProduct }[] {
  return dhlProductsFor(country)
    .filter((p) => dhlBillingNumber(account, p))
    .map((p) => ({
      code: dhlOptionCode(p),
      name: `DHL direkt – ${DHL_PRODUCTS[p].label}`,
      product: p,
    }));
}
