import { redirect } from "next/navigation";

export default function AdminDeletedReservationsPage() {
  redirect("/admin/rezervasyonlar/arsiv?view=silinenler");
}
