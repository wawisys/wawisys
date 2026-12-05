/** Bestand einer Variante je Lager fürs Buchungsblatt – alle Lager, auch leere, in Lager-Reihenfolge */
export function stocksFor(
  warehouses: readonly { id: string; name: string }[],
  byWarehouse: ReadonlyMap<string, number> | Readonly<Record<string, number>> | undefined,
): { id: string; name: string; onHand: number }[] {
  const get = (id: string) =>
    byWarehouse instanceof Map
      ? byWarehouse.get(id)
      : (byWarehouse as Record<string, number> | undefined)?.[id];
  return warehouses.map((w) => ({ id: w.id, name: w.name, onHand: get(w.id) ?? 0 }));
}
