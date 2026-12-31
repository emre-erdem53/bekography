"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import type { ReservationStatus } from "@prisma/client";
import { ReservationItemWorkflowAdmin } from "@/components/admin/reservation-item-workflow-admin";
import { normalizeTrackingData } from "@/lib/normalize-tracking-data";
import type { PostShootSnapshot } from "@/lib/post-shoot";
import {
  getTrackingLinkExpiresAt,
  isTrackingLinkExpired,
  resolveReservationCompletedAt,
} from "@/lib/tracking-access";
import type { TrackingData } from "@/lib/tracking-types";

export type ReservationTrackingMeta = {
  trackingUrl: string;
  status: ReservationStatus;
  completedAt: string | null;
  statusHistory: { status: ReservationStatus; changedAt: string }[];
};

/**
 * Düzenle ekranındaki "Sipariş Süreci" ve müşteri takip linki. Buradaki
 * değişiklikler formdan bağımsız olarak anında kaydedilir.
 */
export function ReservationTrackingAdmin({
  reservationId,
  meta,
  visibleItemIds,
  onWorkflowChange,
}: {
  reservationId: string;
  meta: ReservationTrackingMeta;
  /** Formdan kaldırılan paketlerin süreci gösterilmez. */
  visibleItemIds: string[];
  /** Form eski süreç bilgisini kaydedip üzerine yazmasın diye haber verilir. */
  onWorkflowChange: (postShoot: PostShootSnapshot) => void;
}) {
  const [trackingData, setTrackingData] = useState<TrackingData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/reservations/${reservationId}/tracking`)
      .then((res) => {
        if (!res.ok) throw new Error("tracking");
        return res.json();
      })
      .then((payload) => {
        if (!cancelled) setTrackingData(normalizeTrackingData(payload));
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reservationId]);

  function handleWorkflowChange(postShoot: PostShootSnapshot) {
    setTrackingData((prev) =>
      prev ? normalizeTrackingData({ ...prev, postShoot }) : prev,
    );
    onWorkflowChange(postShoot);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(meta.trackingUrl);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    window.setTimeout(() => setCopyState("idle"), 2000);
  }

  const isCompleted = meta.status === "teslim_edildi";
  const completedAt = resolveReservationCompletedAt({
    status: meta.status,
    completedAt: meta.completedAt ? new Date(meta.completedAt) : null,
    statusHistory: meta.statusHistory.map((entry) => ({
      status: entry.status,
      changedAt: new Date(entry.changedAt),
    })),
  });
  const linkExpiresAt = getTrackingLinkExpiresAt(completedAt);
  const linkExpired = isTrackingLinkExpired(completedAt);
  const items = (trackingData?.items ?? []).filter((item) =>
    visibleItemIds.includes(item.id),
  );

  return (
    // Anında kaydedildikleri için bu alanlar formu "kaydedilmemiş" saymaz.
    <div
      className="space-y-6"
      onChange={(event) => event.stopPropagation()}
      onInput={(event) => event.stopPropagation()}
    >
      <div className="rounded-2xl border border-white/10 bg-[#0f0f0f] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-white">Sipariş Süreci</h2>
          {isCompleted ? (
            <p className="text-sm text-emerald-400">
              Tamamlandı
              {completedAt
                ? ` · ${format(completedAt, "d MMMM yyyy", { locale: tr })}`
                : ""}
            </p>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Her paketin aşaması ve son günleri. Buradaki değişiklikler{" "}
          <span className="text-zinc-200">anında kaydedilir</span>. Yeni
          eklediğiniz paket ve süreç bölümleri, formu kaydettikten sonra burada
          görünür.
        </p>
        {loadError ? (
          <p className="mt-4 text-sm text-red-400">
            Süreç bilgisi yüklenemedi. Sayfayı yenileyip tekrar deneyin.
          </p>
        ) : !trackingData ? (
          <p className="mt-4 text-sm text-zinc-500">Yükleniyor...</p>
        ) : (
          <div className="mt-4 space-y-3">
            {items.map((item) => (
              <ReservationItemWorkflowAdmin
                key={item.id}
                reservationId={reservationId}
                itemId={item.id}
                itemTitle={[
                  item.serviceAreaTitle,
                  item.packageTitle,
                  item.shootTypeLabel,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                postShoot={trackingData.postShoot}
                workflow={item.workflow}
                hasPrinting={item.hasPrinting}
                stageDefinitions={item.stageDefinitions}
                onWorkflowChange={handleWorkflowChange}
              />
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#0f0f0f] p-5">
        <h2 className="font-semibold text-white">Müşteri Takip Linki</h2>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
          <p className="min-w-0 flex-1 break-all text-sm text-zinc-400 sm:truncate">
            {meta.trackingUrl}
          </p>
          <button
            type="button"
            onClick={() => void copyLink()}
            disabled={linkExpired}
            className="w-full shrink-0 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
          >
            {copyState === "copied"
              ? "Kopyalandı!"
              : copyState === "failed"
                ? "Kopyalanamadı"
                : "Takip Linkini Kopyala"}
          </button>
        </div>
        {isCompleted && linkExpiresAt ? (
          <p
            className={`mt-3 text-sm ${
              linkExpired ? "text-amber-300" : "text-zinc-500"
            }`}
          >
            {linkExpired
              ? `Müşteri linki ${format(linkExpiresAt, "d MMMM yyyy", { locale: tr })} tarihinde devre dışı kaldı.`
              : `Müşteri linki ${format(linkExpiresAt, "d MMMM yyyy", { locale: tr })} tarihine kadar aktif.`}
          </p>
        ) : null}
      </div>
    </div>
  );
}
