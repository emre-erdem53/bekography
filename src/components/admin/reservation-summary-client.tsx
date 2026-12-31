"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Pencil } from "lucide-react";
import { TrackingOrderView } from "@/components/tracking/tracking-order-view";
import { normalizeTrackingData } from "@/lib/normalize-tracking-data";
import { exportElementToPdf } from "@/lib/export-tracking-pdf";
import {
  buildReservationPdfFileName,
  formatCoupleName,
} from "@/lib/reservation-utils";
import type { TrackingData } from "@/lib/tracking-types";

export function ReservationSummaryClient({
  reservationId,
  data,
  isDeleted = false,
}: {
  reservationId: string;
  data: TrackingData;
  isDeleted?: boolean;
}) {
  const exportRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  const trackingData = normalizeTrackingData(data);

  async function handleDownloadPdf() {
    if (!exportRef.current) return;

    setDownloading(true);
    setError("");

    try {
      await exportElementToPdf(
        exportRef.current,
        buildReservationPdfFileName(data.brideName, data.groomName),
      );
    } catch (exportError) {
      console.error("PDF export failed", exportError);
      setError("PDF oluşturulamadı. Lütfen tekrar deneyin.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="-mx-4 -mt-4 sm:-mx-6 sm:-mt-6 md:-mx-8 md:-mt-8">
      {/* Mobilde yönetim başlığının (61px) hemen altında sabitlenir. */}
      <header className="sticky top-[61px] z-40 border-b border-white/10 bg-[#0a0a0a]/95 px-4 py-3 backdrop-blur-md sm:px-6 md:top-0 md:px-8 md:py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              href="/admin/rezervasyonlar"
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white sm:text-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              Rezervasyonlar
            </Link>
            <div className="mt-0.5 flex min-w-0 items-center gap-2">
              <h1 className="truncate text-base font-semibold text-white sm:text-lg">
                {formatCoupleName(data.brideName, data.groomName)}
              </h1>
              {isDeleted ? (
                <span className="shrink-0 rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-red-300">
                  Silinmiş
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              aria-label="PDF İndir"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-white/10 disabled:opacity-50 sm:px-4"
            >
              <Download className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">
                {downloading ? "İndiriliyor..." : "PDF İndir"}
              </span>
            </button>
            <Link
              href={`/admin/rezervasyonlar/${reservationId}/duzenle`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-zinc-200"
            >
              <Pencil className="h-4 w-4" aria-hidden />
              Düzenle
            </Link>
          </div>
        </div>
        {error ? (
          <p role="alert" className="mx-auto mt-2 max-w-5xl text-sm text-red-300">
            {error}
          </p>
        ) : null}
      </header>

      <div className="px-4 pt-2 sm:px-6 md:px-8">
        <TrackingOrderView
          data={trackingData}
          exportRef={exportRef}
          includeProductDetails
        />
      </div>
    </div>
  );
}
