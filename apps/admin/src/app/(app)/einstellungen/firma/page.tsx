import type { Metadata } from "next";
import { schema, withTenant } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { allowed, requirePermission } from "@/lib/session";
import { CompanyForm } from "./company-form";
import { DeleteCompanyForm } from "./delete-form";

export const metadata: Metadata = { title: "Firmenprofil" };

export default async function CompanyPage() {
  const context = await requirePermission("settings:write");
  const { tenant } = context;
  const { profile, row } = await withTenant(db, tenant.tenantId, async (tx) => {
    const [profile] = await tx.select().from(schema.companyProfiles);
    const [row] = await tx.select({ taxMode: schema.tenants.taxMode }).from(schema.tenants);
    return { profile, row };
  });

  return (
    <>
      <PageHeader title="Firmenprofil" />
      <Card>
        <CompanyForm
          initial={{
            legalName: profile?.legalName ?? tenant.name,
            street: profile?.street ?? "",
            postalCode: profile?.postalCode ?? "",
            city: profile?.city ?? "",
            country: profile?.country ?? "DE",
            email: profile?.email ?? "",
            phone: profile?.phone ?? "",
            vatId: profile?.vatId ?? "",
            taxNumber: profile?.taxNumber ?? "",
            bankAccountHolder: profile?.bankAccountHolder ?? "",
            iban: profile?.iban ?? "",
            bic: profile?.bic ?? "",
          }}
          smallBusiness={row?.taxMode === "small_business"}
          logoUrl={profile?.logoPath ? `/media/${profile.logoPath}` : null}
        />
      </Card>
      {allowed(context, "billing:write") ? (
        <Card className="mt-6 space-y-3">
          <h2 className="font-medium">Firma löschen</h2>
          <p className="text-sm text-muted">
            Löscht {tenant.name} endgültig – Shop, Artikel, Bestand, Bestellungen, Kunden, Abos,
            Team-Zugänge und Zahlungsverbindungen. Dein Konto bleibt bestehen
            {context.tenants.length > 1 ? ", du arbeitest dann in deiner anderen Firma weiter" : ""}
            . Nicht möglich mit echten Rechnungen (Aufbewahrungspflicht), laufendem Tarif oder
            verbundener eigener Domain. Auch das Archiv aus weclapp oder plentyONE wird mitgelöscht
            – sichere die PDFs vorher, wenn du sie noch aufbewahren musst.
          </p>
          <DeleteCompanyForm name={tenant.name} />
        </Card>
      ) : null}
    </>
  );
}
