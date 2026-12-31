import { redirect } from "next/navigation";

/** Eski önizleme adresi; önizleme artık rezervasyonun kendi sayfası. */
export default async function LegacyReservationSummaryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/admin/rezervasyonlar/${id}`);
}
