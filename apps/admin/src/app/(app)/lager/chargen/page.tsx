import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/session";

/* Chargen ohne Auswahl: die Übersicht steht unter „MHD“ */
export default async function BatchesPage() {
  await requirePermission("stock:read");
  redirect("/lager/mhd");
}
