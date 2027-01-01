import { listAllCustomers, listCustomerGroups, withTenant } from "@wawisys/db";
import { db } from "@/lib/db";
import { allowed, getTenantContext } from "@/lib/session";
import { toCsv } from "@/lib/csv";

/** Alle Kunden als CSV für Excel. Nur mit eigenem Recht – der Export enthält alle personenbezogenen Daten. */
export async function GET() {
  const context = await getTenantContext();
  if (!context) return new Response("Nicht angemeldet.", { status: 401 });
  if (!allowed(context, "customers:export"))
    return new Response("Keine Berechtigung.", { status: 403 });
  const { customers, groups } = await withTenant(db, context.tenant.tenantId, async (tx) => ({
    customers: await listAllCustomers(tx),
    groups: new Map((await listCustomerGroups(tx)).map((g) => [g.id, g.name])),
  }));

  const rows = [
    [
      "Kundennummer",
      "Vorname",
      "Nachname",
      "Firma",
      "E-Mail",
      "Telefon",
      "Straße",
      "Adresszusatz",
      "PLZ",
      "Ort",
      "Land",
      "Lieferadresse",
      "Notiz",
      "Mitglied",
      "Angelegt",
      // Mit dieser Spalte lässt sich die Datei unter Kunden → Gruppen wieder hochladen (C18)
      "Kundengruppe",
    ],
    ...customers.map((c) => {
      const a = c.billingAddress;
      const s = c.shippingAddress;
      return [
        c.number,
        c.firstName,
        c.lastName,
        c.company,
        c.email,
        c.phone,
        a?.street,
        a?.street2,
        a?.postalCode,
        a?.city,
        a?.country,
        s
          ? [s.name, s.street, `${s.postalCode} ${s.city}`, s.country].filter(Boolean).join(", ")
          : "",
        c.note,
        c.member ? "ja" : "nein",
        c.createdAt.toISOString().slice(0, 10),
        c.customerGroupId ? groups.get(c.customerGroupId) : "",
      ];
    }),
  ];
  const date = new Date().toISOString().slice(0, 10);
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="kunden-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
