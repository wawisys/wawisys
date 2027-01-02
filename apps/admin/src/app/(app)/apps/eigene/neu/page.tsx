import type { Metadata } from "next";
import { APP_SCOPES, WEBHOOK_EVENTS } from "@wawisys/db";
import { Card } from "@wawisys/ui";
import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/session";
import { CustomAppForm } from "../forms";

export const metadata: Metadata = { title: "Neue App" };

export default async function NewCustomAppPage() {
  await requirePermission("apikeys:write");
  return (
    <>
      <PageHeader title="Neue App" />
      <Card>
        <CustomAppForm
          scopes={Object.entries(APP_SCOPES)}
          events={Object.entries(WEBHOOK_EVENTS)}
        />
      </Card>
    </>
  );
}
