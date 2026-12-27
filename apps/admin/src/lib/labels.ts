import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  and,
  cancelShippingLabel,
  eq,
  getOrder,
  getShippingAccount,
  getShippingLabel,
  listShippingLabels,
  orderParcelWeight,
  planShipment,
  saveShippingLabel,
  ShipmentError,
  shipPartial,
  shippingLabelsByIds,
  schema,
  setShippingLabelFile,
  shipOrder,
  withTenant,
  zoneOptionFor,
  type Carrier,
  type ShipmentLine,
  type ShippingLabel,
} from "@wawisys/db";
import { resolveInside } from "@wawisys/media";
import { PDFDocument } from "pdf-lib";
import { db } from "./db";
import { DHL_PRODUCTS, DHL_SANDBOX, DhlClient, DhlError, dhlProductOf, splitStreet } from "./dhl";
import { SENDCLOUD_TEST_OPTION, SendcloudError } from "./sendcloud";
import { dhlBillingNumber, dhlFor, sendcloudFor } from "./shipping";
import { STORAGE_ROOT, tenantDir } from "./storage";

/*
 * Versandetiketten aus der Bestellung (Sprint P1, Schritt 2; DHL direkt seit P1b). Welcher
 * Anbieter das Etikett macht, steht in der Versandart („dhl-direct:…“ = DHL direkt, sonst
 * Sendcloud). Der Anbieter wird außerhalb einer Datenbank-Transaktion gefragt; gespeichert wird
 * danach. Das PDF liegt im Speicher (nicht unter /media) und wird nur über die Admin-Route
 * ausgeliefert.
 */

export class LabelError extends Error {}

/** Fehler der Anbieter, die als Meldung beim Händler ankommen */
export function isProviderError(error: unknown): error is Error {
  return (
    error instanceof LabelError || error instanceof SendcloudError || error instanceof DhlError
  );
}

/** Länder ohne Zollanmeldung (EU); für die anderen fehlen in P1 die Zolldaten */
export const EU_COUNTRIES = new Set([
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
]);

/** Versanddienst aus Sendclouds Kürzel („dhl_de“, „dpd“, „hermes_de“ …) */
export function carrierFromCode(code: string): Carrier {
  const c = code.toLowerCase();
  if (c.startsWith("dhl")) return "dhl";
  if (c.startsWith("dpd")) return "dpd";
  if (c.startsWith("hermes")) return "hermes";
  if (c.startsWith("gls")) return "gls";
  if (c.startsWith("ups")) return "ups";
  if (c.includes("deutsche_post") || c.startsWith("post")) return "post";
  return "other";
}

function labelPath(tenantId: string, labelId: string): string {
  return path.posix.join(tenantDir(tenantId), "labels", `${labelId}.pdf`);
}

async function storePdf(tenantId: string, labelId: string, pdf: Buffer): Promise<string> {
  const relative = labelPath(tenantId, labelId);
  const target = resolveInside(STORAGE_ROOT, relative)!;
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, pdf);
  return relative;
}

export interface CreateLabelInput {
  orderId: string;
  /** Versandart; bei Testbestellungen immer das kostenlose Test-Etikett */
  optionCode: string;
  optionName: string;
  /** null = aus den Artikeln berechnet (bei einer Teilsendung nur aus ihren Mengen) */
  weightGrams: number | null;
  markShipped: boolean;
  userId: string;
  /**
   * Etikett für eine Teilsendung (L3): diese Mengen gehen mit dem Etikett raus – als Teilsendung
   * mit seiner Sendungsnummer, oder als Versand, wenn damit alles raus ist.
   */
  lines?: ShipmentLine[];
  /** PDF gleich holen (einzeln ja; bei Sammeletiketten kommt ein gemeinsames PDF) */
  fetchPdf?: boolean;
}

export interface CreatedLabel {
  label: ShippingLabel;
  /** Bestellung als versendet markiert (Mail an den Kunden geht raus) */
  shipped: boolean;
  /** Teilsendung mit diesem Etikett (L3) */
  partial?: number;
}

/** Etikett erstellen: prüfen, bei Sendcloud anmelden, speichern, PDF ablegen, ggf. versenden */
export async function createLabel(
  tenantId: string,
  input: CreateLabelInput,
): Promise<CreatedLabel> {
  const lines = input.lines;
  const { sendcloud, dhl, order, active } = await withTenant(db, tenantId, async (tx) => {
    // Teilsendung: Mengen prüfen, bevor das Etikett etwas kostet
    if (lines) await planShipment(tx, input.orderId, lines);
    return {
      sendcloud: await getShippingAccount(tx, "sendcloud"),
      dhl: await getShippingAccount(tx, "dhl"),
      order: await getOrder(tx, input.orderId),
      // Offen ist ein Etikett, das noch zu keiner Teilsendung gehört
      active: (await listShippingLabels(tx, input.orderId)).filter(
        (l) => l.status === "created" && !l.orderShipmentId,
      ),
    };
  });
  if (!order) throw new LabelError("Bestellung nicht gefunden.");
  if (order.status !== "paid" && order.status !== "shipped")
    throw new LabelError("Etiketten gibt es nur für bezahlte Bestellungen.");
  if (!order.ships || !order.shippingAddress)
    throw new LabelError("Diese Bestellung wird nicht versendet.");
  if (active.length > 0)
    throw new LabelError("Es gibt schon ein Etikett. Erst stornieren, dann ein neues erstellen.");
  const address = order.shippingAddress;
  if (!EU_COUNTRIES.has(address.country))
    throw new LabelError(
      "Für Länder außerhalb der EU braucht das Etikett Zolldaten – bitte beim Versanddienst direkt erstellen.",
    );

  const product = dhlProductOf(input.optionCode);
  const weightGrams =
    input.weightGrams ??
    (await withTenant(db, tenantId, async (tx) => {
      const account = (product ? dhl : sendcloud) ?? dhl ?? sendcloud;
      if (!account)
        throw new LabelError("Erst unter Einstellungen → Versand Sendcloud oder DHL verbinden.");
      return orderParcelWeight(tx, order.id, account, lines);
    }));
  let made: {
    provider: "sendcloud" | "dhl";
    shipmentId: string;
    parcelId: string;
    optionCode: string;
    optionName: string;
    carrierCode: string;
    carrierName: string;
    trackingNumber: string | null;
    pdf: Buffer | null;
    fetchPdf: (() => Promise<Buffer>) | null;
  };
  if (product) {
    // DHL direkt; Testbestellungen immer in der Sandbox (kostenlos)
    if (!dhl) throw new LabelError("Erst unter Einstellungen → Versand mit DHL verbinden.");
    if (!dhl.sender) throw new LabelError("Bei DHL fehlt der Absender (Einstellungen → Versand).");
    if (weightGrams > DHL_PRODUCTS[product].maxGrams)
      throw new LabelError(
        `${DHL_PRODUCTS[product].label}: höchstens ${(DHL_PRODUCTS[product].maxGrams / 1000).toLocaleString("de-DE")} kg.`,
      );
    const sandbox = order.test || dhl.sandbox;
    const client = sandbox ? new DhlClient({ ...DHL_SANDBOX, sandbox: true }) : dhlFor(dhl);
    const billingNumber = sandbox
      ? DHL_SANDBOX.billingNumber(product)
      : dhlBillingNumber(dhl, product);
    if (!billingNumber)
      throw new LabelError(`Für ${DHL_PRODUCTS[product].label} fehlt die Abrechnungsnummer.`);
    // E-Mail und Telefon gehen nicht an DHL – dafür bräuchte es die Einwilligung der Kunden
    const created = await client.create(
      {
        product,
        billingNumber,
        refNo: `Bestellung ${order.number}`,
        shipper: dhl.sender,
        consignee: { ...address, ...splitStreet(address.street) },
        weightGrams,
      },
      dhl.labelFormat,
    );
    made = {
      provider: "dhl",
      shipmentId: created.shipmentNo,
      parcelId: created.shipmentNo,
      optionCode: input.optionCode,
      optionName: sandbox ? `${input.optionName} (Test)` : input.optionName,
      carrierCode: "dhl",
      carrierName: "DHL",
      trackingNumber: created.shipmentNo,
      pdf: created.pdf,
      fetchPdf: () => client.labelPdf(created.shipmentNo, dhl.labelFormat),
    };
  } else {
    if (!sendcloud)
      throw new LabelError("Erst unter Einstellungen → Versand mit Sendcloud verbinden.");
    const client = sendcloudFor(sendcloud);
    const optionCode = order.test ? SENDCLOUD_TEST_OPTION : input.optionCode;
    const announced = await client.announce({
      senderAddressId: sendcloud.senderAddressId,
      to: { ...address, email: order.email, phone: order.phone },
      orderNumber: String(order.number),
      totalCents: order.total,
      weightGrams,
      optionCode,
    });
    made = {
      provider: "sendcloud",
      shipmentId: announced.shipmentId,
      parcelId: announced.parcelId,
      optionCode,
      optionName: order.test ? "Test-Etikett (kostenlos)" : input.optionName,
      carrierCode: announced.carrierCode,
      carrierName: announced.carrierName,
      trackingNumber: announced.trackingNumber,
      pdf: null,
      fetchPdf:
        input.fetchPdf === false
          ? null
          : () => client.labelPdf(announced.parcelId, sendcloud.labelFormat),
    };
  }

  const result = await withTenant(db, tenantId, async (tx) => {
    const label = await saveShippingLabel(tx, tenantId, {
      orderId: order.id,
      provider: made.provider,
      shipmentId: made.shipmentId,
      parcelId: made.parcelId,
      optionCode: made.optionCode,
      optionName: made.optionName,
      carrierCode: made.carrierCode,
      carrierName: made.carrierName,
      trackingNumber: made.trackingNumber,
      weight: weightGrams,
      test: order.test,
      createdBy: input.userId,
    });
    let shipped = false;
    if (input.markShipped && made.trackingNumber && !lines) {
      const outcome = await shipOrder(tx, tenantId, order.id, {
        carrier: carrierFromCode(made.carrierCode),
        trackingNumber: made.trackingNumber,
      });
      shipped = outcome === "shipped";
    }
    return { label, shipped } as CreatedLabel;
  });

  // PDF ablegen (DHL liefert es gleich mit); klappt das nicht, holt die Download-Route es später
  try {
    const pdf = made.pdf ?? (made.fetchPdf ? await made.fetchPdf() : null);
    if (pdf) {
      const file = await storePdf(tenantId, result.label.id, pdf);
      await withTenant(db, tenantId, (tx) => setShippingLabelFile(tx, result.label.id, file));
      result.label.file = file;
    }
  } catch (error) {
    if (!isProviderError(error)) throw error;
  }
  // Etikett je Teilsendung (L3): die Mengen gehen mit diesem Etikett raus. Eigene Transaktion –
  // scheitert sie, bleibt das gekaufte Etikett als offenes Etikett der Bestellung stehen.
  if (lines) {
    try {
      const outcome = await withTenant(db, tenantId, (tx) =>
        shipPartial(tx, tenantId, order.id, {
          lines,
          carrier: carrierFromCode(made.carrierCode),
          trackingNumber: made.trackingNumber,
          userId: input.userId,
          labelId: result.label.id,
        }),
      );
      if (outcome.status === "shipped") result.shipped = true;
      else result.partial = outcome.number;
    } catch (error) {
      if (!(error instanceof ShipmentError)) throw error;
      throw new LabelError(
        `Etikett erstellt, aber nicht versendet: ${error.message} Das Etikett steht als offenes Etikett in der Bestellung.`,
      );
    }
  }

  return result;
}

export interface BulkResult {
  created: {
    orderId: string;
    number: number;
    labelId: string;
    trackingNumber: string | null;
    provider: "sendcloud" | "dhl";
  }[];
  skipped: { orderId: string; number: number; reason: string }[];
  shipped: number;
}

/**
 * Sammeletiketten: je Bestellung die Versandart ihrer Zone und das berechnete Gewicht; was nicht
 * geht (keine Versandart, außerhalb der EU, Sendcloud lehnt ab), steht mit Grund in `skipped`.
 * Nacheinander, damit Sendcloud nicht drosselt; höchstens MAX_LABELS_PER_PDF auf einmal.
 */
export async function createLabels(
  tenantId: string,
  orderIds: string[],
  options: { markShipped: boolean; userId: string },
): Promise<BulkResult> {
  const result: BulkResult = { created: [], skipped: [], shipped: 0 };
  const plans = await withTenant(db, tenantId, async (tx) => {
    const sendcloud = await getShippingAccount(tx, "sendcloud");
    const dhl = await getShippingAccount(tx, "dhl");
    if (!sendcloud && !dhl)
      throw new LabelError("Erst unter Einstellungen → Versand Sendcloud oder DHL verbinden.");
    const list = [];
    for (const id of orderIds) {
      const order = await getOrder(tx, id);
      if (!order) continue;
      const country = order.shippingAddress?.country ?? "";
      const option = country ? await zoneOptionFor(tx, country) : null;
      // Gewichte (Verpackung, Standard) vom Anbieter der Versandart
      const account = (dhlProductOf(option?.code) ? dhl : sendcloud) ?? dhl ?? sendcloud!;
      list.push({ order, option, weight: await orderParcelWeight(tx, id, account) });
    }
    return list;
  });
  for (const { order, option, weight } of plans) {
    // Testbestellung ohne Versandart: Sendclouds Test-Etikett, falls verbunden
    if (!option && !order.test) {
      result.skipped.push({
        orderId: order.id,
        number: order.number,
        reason: `Keine Versandart für ${order.shippingAddress?.country ?? "dieses Land"} – unter Einstellungen → Versand je Zone wählen.`,
      });
      continue;
    }
    try {
      const { label, shipped } = await createLabel(tenantId, {
        orderId: order.id,
        optionCode: option?.code ?? "",
        optionName: option?.name ?? "",
        weightGrams: weight,
        markShipped: options.markShipped,
        userId: options.userId,
        fetchPdf: false,
      });
      result.created.push({
        orderId: order.id,
        number: order.number,
        labelId: label.id,
        trackingNumber: label.trackingNumber,
        provider: label.provider,
      });
      if (shipped) result.shipped++;
    } catch (error) {
      if (!isProviderError(error)) throw error;
      result.skipped.push({ orderId: order.id, number: order.number, reason: error.message });
    }
  }
  return result;
}

/**
 * Mehrere Etiketten in einem PDF (nur aktive, höchstens 20). Sendcloud-Etiketten kommen gesammelt
 * von Sendcloud, DHL-Etiketten aus dem Speicher (sonst von DHL); gemischt fügt pdf-lib sie zu
 * einem PDF zusammen (Entscheidung 95).
 */
export async function labelsPdf(tenantId: string, labelIds: string[]): Promise<Buffer | null> {
  const { labels, sendcloud } = await withTenant(db, tenantId, async (tx) => ({
    labels: (await shippingLabelsByIds(tx, labelIds)).filter((l) => l.status === "created"),
    sendcloud: await getShippingAccount(tx, "sendcloud"),
  }));
  if (labels.length === 0) return null;
  const parts: Buffer[] = [];
  const fromSendcloud = labels.filter((l) => l.provider === "sendcloud");
  if (fromSendcloud.length > 0 && sendcloud)
    parts.push(
      await sendcloudFor(sendcloud).labelsPdf(
        fromSendcloud.map((l) => l.parcelId),
        sendcloud.labelFormat,
      ),
    );
  for (const label of labels.filter((l) => l.provider === "dhl")) {
    const found = await labelPdf(tenantId, label.id);
    if (found) parts.push(found.pdf);
  }
  if (parts.length <= 1) return parts[0] ?? null;
  return mergePdfs(parts);
}

/** PDFs aneinanderhängen (Seiten unverändert, keine Skalierung – DHL verlangt Originalgröße) */
export async function mergePdfs(parts: Buffer[]): Promise<Buffer> {
  const merged = await PDFDocument.create();
  for (const part of parts) {
    const doc = await PDFDocument.load(part);
    for (const page of await merged.copyPages(doc, doc.getPageIndices())) merged.addPage(page);
  }
  return Buffer.from(await merged.save());
}

/** PDF eines Etiketts – aus dem Speicher oder, falls es noch fehlt, vom Anbieter */
export async function labelPdf(
  tenantId: string,
  labelId: string,
): Promise<{ pdf: Buffer; label: ShippingLabel } | null> {
  const label = await withTenant(db, tenantId, (tx) => getShippingLabel(tx, labelId));
  if (!label) return null;
  const stored = label.file ? resolveInside(STORAGE_ROOT, label.file) : null;
  if (stored) {
    const pdf = await readFile(stored).catch(() => null);
    if (pdf) return { pdf, label };
  }
  const account = await withTenant(db, tenantId, (tx) => getShippingAccount(tx, label.provider));
  if (!account) return null;
  const pdf =
    label.provider === "dhl"
      ? await (
          label.test || account.sandbox
            ? new DhlClient({ ...DHL_SANDBOX, sandbox: true })
            : dhlFor(account)
        ).labelPdf(label.shipmentId, account.labelFormat)
      : await sendcloudFor(account).labelPdf(label.parcelId, account.labelFormat);
  const file = await storePdf(tenantId, label.id, pdf);
  await withTenant(db, tenantId, (tx) => setShippingLabelFile(tx, label.id, file));
  return { pdf, label };
}

/**
 * Etikett stornieren. Steht seine Sendungsnummer an der Bestellung, wird sie dort entfernt (der
 * Status „versendet“ bleibt – die Mail ist schon raus).
 */
export async function cancelLabel(
  tenantId: string,
  labelId: string,
): Promise<"cancelled" | "queued"> {
  const label = await withTenant(db, tenantId, (tx) => getShippingLabel(tx, labelId));
  if (!label || label.status !== "created")
    throw new LabelError("Dieses Etikett ist schon storniert.");
  const acc = await withTenant(db, tenantId, (tx) => getShippingAccount(tx, label.provider));
  if (!acc)
    throw new LabelError(
      `${label.provider === "dhl" ? "DHL" : "Sendcloud"} ist nicht mehr verbunden.`,
    );
  let outcome: "cancelled" | "queued" = "cancelled";
  if (label.provider === "dhl")
    await (
      label.test || acc.sandbox ? new DhlClient({ ...DHL_SANDBOX, sandbox: true }) : dhlFor(acc)
    ).cancel(label.shipmentId);
  else outcome = await sendcloudFor(acc).cancel(label.shipmentId);
  await withTenant(db, tenantId, async (tx) => {
    await cancelShippingLabel(tx, label.id);
    if (label.trackingNumber)
      await tx
        .update(schema.orders)
        .set({ trackingNumber: null, updatedAt: new Date() })
        .where(
          and(
            eq(schema.orders.id, label.orderId),
            eq(schema.orders.trackingNumber, label.trackingNumber),
          ),
        );
  });
  return outcome;
}
