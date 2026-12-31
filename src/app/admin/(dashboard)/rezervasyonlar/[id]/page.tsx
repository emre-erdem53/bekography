import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ReservationSummaryClient } from "@/components/admin/reservation-summary-client";
import { buildTrackingPayloadById } from "@/lib/build-tracking-payload";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Müşteri Önizlemesi",
};

/** Rezervasyona tıklanınca açılan ekran: müşterinin gördüğü sipariş formu. */
export default async function ReservationPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const reservation = await prisma.reservation.findUnique({
    where: { id },
    select: { status: true, deletedAt: true },
  });

  if (!reservation) notFound();
  // Taslağın önizlenecek içeriği henüz yok; doğrudan forma gidilir.
  if (reservation.status === "taslak") {
    redirect(`/admin/rezervasyonlar/${id}/duzenle`);
  }

  const data = await buildTrackingPayloadById(id);
  if (!data) notFound();

  return (
    <ReservationSummaryClient
      reservationId={id}
      data={data}
      isDeleted={Boolean(reservation.deletedAt)}
    />
  );
}
