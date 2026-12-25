/*
 * Teillieferungen (Versand ausbauen): reine Regeln. Versendet werden nur Positionen mit Paket –
 * Downloads, Gutscheine und Gebühren gelten als erledigt. Eine Bestellung ist vollständig
 * versendet, wenn bei keiner Position mehr etwas offen ist.
 */

export interface ShippableItem {
  id: string;
  quantity: number;
  /** schon in Sendungen */
  shipped: number;
}

export interface ShipmentLine {
  orderItemId: string;
  quantity: number;
}

export function openQuantity(item: ShippableItem): number {
  return Math.max(0, item.quantity - item.shipped);
}

/** Alles, was noch offen ist, als Sendungspositionen */
export function remainingLines(items: ShippableItem[]): ShipmentLine[] {
  return items
    .map((i) => ({ orderItemId: i.id, quantity: openQuantity(i) }))
    .filter((l) => l.quantity > 0);
}

/**
 * Prüft eine Teilsendung gegen die offenen Mengen; gibt die bereinigten Positionen (ohne Menge 0)
 * oder eine deutsche Fehlermeldung zurück.
 */
export function checkShipment(
  items: ShippableItem[],
  lines: ShipmentLine[],
): { ok: true; lines: ShipmentLine[] } | { ok: false; error: string } {
  const byId = new Map(items.map((i) => [i.id, i]));
  const merged = new Map<string, number>();
  for (const l of lines) {
    if (!Number.isInteger(l.quantity) || l.quantity < 0)
      return { ok: false, error: "Mengen bitte als ganze Zahlen ab 0 angeben." };
    if (l.quantity === 0) continue;
    if (!byId.has(l.orderItemId))
      return { ok: false, error: "Diese Position gehört nicht zur Bestellung." };
    merged.set(l.orderItemId, (merged.get(l.orderItemId) ?? 0) + l.quantity);
  }
  if (merged.size === 0) return { ok: false, error: "Bitte mindestens eine Menge eintragen." };
  for (const [id, quantity] of merged) {
    const open = openQuantity(byId.get(id)!);
    if (quantity > open)
      return {
        ok: false,
        error:
          open === 0
            ? "Eine Position ist schon vollständig versendet."
            : `Höchstens ${open} Stück sind bei einer Position noch offen.`,
      };
  }
  return {
    ok: true,
    lines: [...merged].map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
  };
}

/** Nach dieser Sendung ist nichts mehr offen */
export function completesOrder(items: ShippableItem[], lines: ShipmentLine[]): boolean {
  const sent = new Map<string, number>();
  for (const l of lines) sent.set(l.orderItemId, (sent.get(l.orderItemId) ?? 0) + l.quantity);
  return items.every((i) => openQuantity(i) - (sent.get(i.id) ?? 0) <= 0);
}
