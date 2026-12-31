import { redirect } from "next/navigation";
import { ReservationsAdminClient } from "@/components/admin/reservations-admin-client";

export default async function AdminReservationsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  // Eski "silinenler" adresi arşive taşındı.
  if ((await searchParams).view === "silinenler") {
    redirect("/admin/rezervasyonlar/arsiv?view=silinenler");
  }
  return <ReservationsAdminClient mode="upcoming" />;
}
