import { redirect } from "next/navigation";

/* Die Medien haben einen eigenen Menüpunkt bekommen – alte Lesezeichen führen dorthin */
export default function OldMediaPage() {
  redirect("/medien");
}
