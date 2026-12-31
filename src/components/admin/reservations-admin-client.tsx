"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import type { ReservationStatus } from "@prisma/client";
import { Archive, Plus, Trash2 } from "lucide-react";
import { ReservationCharts } from "@/components/admin/reservation-charts";
import { ReservationListToolbar } from "@/components/admin/reservation-list-toolbar";
import { ReservationStatusFilters } from "@/components/admin/reservation-status-filters";
import {
  deleteReservation,
  restoreReservation,
} from "@/components/admin/reservation-status-actions";
import {
  formatReservationListLocation,
  formatReservationListShootDate,
  getReservationListPackageSegments,
  getReservationListStageSegments,
  reservationMatchesWorkflowStage,
  type ReservationListColoredSegment,
} from "@/lib/reservation-list";
import {
  EMPTY_FILTERS,
  countActiveFilters,
  getTodayKey,
  isReservationSortMode,
  matchesReservationFilters,
  sortReservationList,
  type ReservationFilters,
  type ReservationSortMode,
} from "@/lib/reservation-list-filters";
import { RESERVATION_STATUS_LABELS, type PaymentType } from "@/lib/constants";
import { draftReservationDisplayName } from "@/lib/reservation-draft";
import type { TrackingWorkflowStageId } from "@/lib/tracking-workflow";

type ReservationItem = {
  id: string;
  shootDate: string;
  startTime?: string | null;
  departureTime?: string | null;
  readyTime?: string | null;
  location: string;
  paymentType: PaymentType;
  productSnapshot: unknown;
  shootType: {
    label: string;
    package: {
      title: string;
      serviceArea: { title: string; accentColor?: string; sortOrder?: number };
    };
  };
};

type Reservation = {
  id: string;
  brideName: string;
  brideFirstName?: string;
  brideLastName?: string;
  groomName: string;
  groomFirstName?: string;
  groomLastName?: string;
  status: ReservationStatus;
  postShoot: unknown;
  createdAt?: string;
  deletedAt: string | null;
  bridePhone: string;
  groomPhone: string;
  totalPrice: number;
  discountAmount: number;
  discountEnabled: boolean;
  installments: { amount: number; dueDate: string; paidAt: string | null }[];
  items: ReservationItem[];
};

type YearOption = {
  year: number;
  count: number;
};

type SortOption = { value: ReservationSortMode; label: string };

const UPCOMING_SORT_OPTIONS: SortOption[] = [
  { value: "shoot", label: "Yakın tarihten uzağa" },
  { value: "shoot-desc", label: "Uzak tarihten yakına" },
  { value: "created", label: "Son eklenen önce" },
  { value: "alpha", label: "Alfabetik (A-Z)" },
];

const ARCHIVE_SORT_OPTIONS: SortOption[] = [
  { value: "shoot", label: "Çekim tarihi: eskiden yeniye" },
  { value: "shoot-desc", label: "Çekim tarihi: yeniden eskiye" },
  { value: "created", label: "Son eklenen önce" },
  { value: "alpha", label: "Alfabetik (A-Z)" },
];

const LIST_PATH = "/admin/rezervasyonlar";
const ARCHIVE_PATH = "/admin/rezervasyonlar/arsiv";

function archiveHref(year: number | null, deleted: boolean): string {
  const params = new URLSearchParams();
  if (deleted) params.set("view", "silinenler");
  if (year) params.set("year", String(year));
  const query = params.toString();
  return query ? `${ARCHIVE_PATH}?${query}` : ARCHIVE_PATH;
}

const secondaryButtonClass =
  "inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/10 sm:flex-none";

function getReservationListSurfaceClass(reservation: Reservation): string {
  if (reservation.deletedAt) {
    return "border-red-500/25 bg-red-500/10 hover:border-red-500/35";
  }
  if (reservation.status === "taslak") {
    return "border-amber-400/30 bg-amber-500/10 hover:border-amber-400/45";
  }
  if (reservation.status === "teslim_edildi") {
    return "border-emerald-500/25 bg-emerald-500/10 hover:border-emerald-500/35";
  }
  return "border-white/10 bg-[#0f0f0f] hover:border-white/20";
}

function isReservationManageable(reservation: Reservation): boolean {
  return !reservation.deletedAt && reservation.status !== "teslim_edildi";
}

function reservationPrimaryHref(reservation: Reservation): string {
  if (reservation.status === "taslak") {
    return `/admin/rezervasyonlar/${reservation.id}/duzenle`;
  }
  return `/admin/rezervasyonlar/${reservation.id}`;
}

function ReservationTitle({ reservation }: { reservation: Reservation }) {
  const title = draftReservationDisplayName(reservation);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <p className="min-w-0 font-medium text-white">{title}</p>
      {reservation.status === "taslak" ? (
        <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200">
          {RESERVATION_STATUS_LABELS.taslak}
        </span>
      ) : null}
    </div>
  );
}

/**
 * `upcoming`: ana ekran, bugünden itibaren çekimi olan rezervasyonlar ve grafikler.
 * `archive`: geçmiş ve gelecek tüm rezervasyonlar, yıl sekmeleri, iş aşaması.
 */
export function ReservationsAdminClient({
  mode,
}: {
  mode: "upcoming" | "archive";
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isArchive = mode === "archive";
  const selectedYear = isArchive
    ? Number(searchParams.get("year")) || null
    : null;
  const showDeletedView =
    isArchive && searchParams.get("view") === "silinenler";
  const [today] = useState(() => getTodayKey());
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [yearOptions, setYearOptions] = useState<YearOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [stageFilter, setStageFilter] = useState<TrackingWorkflowStageId | null>(
    null,
  );
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<ReservationFilters>(EMPTY_FILTERS);
  const [sortMode, setSortMode] = useState<ReservationSortMode>("shoot");
  const sortStorageKey = `bekography-admin-reservation-sort-${mode}`;

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(sortStorageKey);
      if (isReservationSortMode(stored)) setSortMode(stored);
    } catch {
      // depolama erişilemezse varsayılan sıralama kullanılır
    }
  }, [sortStorageKey]);

  function handleSortChange(next: ReservationSortMode) {
    setSortMode(next);
    try {
      window.localStorage.setItem(sortStorageKey, next);
    } catch {
      // yok say
    }
  }

  const filteredReservations = useMemo(() => {
    const filtered = reservations.filter(
      (reservation) =>
        (!stageFilter ||
          reservationMatchesWorkflowStage(reservation, stageFilter)) &&
        matchesReservationFilters(reservation, filters, query, today),
    );
    return sortReservationList(
      filtered,
      sortMode,
      isArchive ? undefined : today,
    );
  }, [reservations, stageFilter, filters, query, today, sortMode, isArchive]);

  const serviceOptions = useMemo(() => {
    const services = new Map<string, { color: string; order: number }>();
    for (const reservation of reservations) {
      for (const item of reservation.items) {
        const area = item.shootType.package.serviceArea;
        services.set(area.title, {
          color: area.accentColor || "#a1a1aa",
          order: area.sortOrder ?? 0,
        });
      }
    }
    return [...services]
      .map(([title, value]) => ({ title, ...value }))
      .sort((a, b) => a.order - b.order);
  }, [reservations]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    setStageFilter(null);
    const params = new URLSearchParams();
    if (!isArchive) params.set("scope", "upcoming");
    if (selectedYear) params.set("year", String(selectedYear));
    if (showDeletedView) params.set("view", "silinenler");
    fetch(`/api/admin/reservations?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error("reservations");
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        setReservations(data.reservations ?? []);
        setYearOptions(data.yearOptions ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setReservations([]);
        setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isArchive, selectedYear, showDeletedView]);

  function handleFiltersChange(next: ReservationFilters) {
    setFilters(next);
    // Tarih aralığı seçili yılın dışına taşabilir; aramayı tüm yıllarda yap.
    if ((next.from || next.to) && selectedYear) {
      router.push(archiveHref(null, showDeletedView));
    }
  }

  function handleYearChange(year: number | null) {
    setFilters((current) => ({ ...current, from: "", to: "" }));
    router.push(archiveHref(year, showDeletedView));
  }

  const isFiltered =
    Boolean(query.trim()) ||
    stageFilter !== null ||
    countActiveFilters(filters) > 0;
  const countLabel = isFiltered
    ? `${filteredReservations.length} / ${reservations.length}`
    : String(reservations.length);

  async function handleDelete(id: string) {
    const deleted = await deleteReservation(id);
    if (!deleted) return;
    setReservations((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleRestore(id: string) {
    const restored = await restoreReservation(id);
    if (!restored) return;
    setReservations((prev) => prev.filter((item) => item.id !== id));
  }

  const detailHref = (id: string) => `/admin/rezervasyonlar/${id}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-xl font-semibold text-white sm:text-2xl">
              {showDeletedView
                ? "Silinen Rezervasyonlar"
                : isArchive
                  ? "Rezervasyon Arşivi"
                  : "Rezervasyonlar"}
            </h1>
            {!loading ? (
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium tabular-nums text-zinc-300">
                {countLabel} rezervasyon
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-zinc-400">
            {showDeletedView
              ? "Silinen rezervasyonları görüntüleyin ve geri getirin"
              : isArchive
                ? "Geçmiş ve gelecek tüm rezervasyonlar"
                : "Bugün ve sonrasındaki çekimler"}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {isArchive ? (
            <>
              <Link href={LIST_PATH} className={secondaryButtonClass}>
                Gelecek Rezervasyonlar
              </Link>
              <Link
                href={archiveHref(selectedYear, !showDeletedView)}
                className={secondaryButtonClass}
              >
                {showDeletedView ? "Arşive Dön" : "Silinenler"}
              </Link>
            </>
          ) : (
            <>
              <Link href={ARCHIVE_PATH} className={secondaryButtonClass}>
                <Archive className="h-4 w-4" aria-hidden />
                Arşiv
              </Link>
              <Link
                href="/admin/rezervasyonlar/yeni"
                className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black sm:flex-none"
              >
                <Plus className="h-4 w-4" aria-hidden />
                Yeni Rezervasyon
              </Link>
            </>
          )}
        </div>
      </div>

      {isArchive ? (
        <div
          role="group"
          aria-label="Rezervasyon yılı"
          className="flex gap-1.5 overflow-x-auto pb-1"
        >
          {[
            {
              year: null,
              count: yearOptions.reduce((sum, option) => sum + option.count, 0),
            },
            ...[...yearOptions].sort((a, b) => a.year - b.year),
          ].map((option) => {
            const active = option.year === selectedYear;
            return (
              <button
                key={option.year ?? "all"}
                type="button"
                aria-pressed={active}
                onClick={() => handleYearChange(option.year)}
                className={`shrink-0 rounded-xl border px-3.5 py-1.5 text-sm font-medium tabular-nums transition ${
                  active
                    ? "border-white bg-white text-black"
                    : "border-white/10 bg-[#141414] text-zinc-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {option.year ?? "Tümü"}
                <span
                  className={`ml-1.5 text-xs ${active ? "text-black/60" : "text-zinc-500"}`}
                >
                  {option.count}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {!isArchive && !loading && !loadError ? (
        <ReservationCharts reservations={reservations} today={today} />
      ) : null}

      {isArchive && !loading && reservations.length > 0 && !showDeletedView ? (
        <ReservationStatusFilters
          reservations={reservations}
          stageFilter={stageFilter}
          onStageFilterChange={setStageFilter}
          onClearFilters={() => setStageFilter(null)}
        />
      ) : null}

      <ReservationListToolbar
        query={query}
        onQueryChange={setQuery}
        sortMode={sortMode}
        sortOptions={isArchive ? ARCHIVE_SORT_OPTIONS : UPCOMING_SORT_OPTIONS}
        onSortChange={handleSortChange}
        filters={filters}
        onFiltersChange={handleFiltersChange}
        serviceOptions={serviceOptions}
        today={today}
      />

      {loading ? (
        <p className="text-zinc-400">Yükleniyor...</p>
      ) : loadError ? (
        <p role="alert" className="text-red-400">
          Rezervasyonlar yüklenemedi. Sayfayı yenileyip tekrar deneyin.
        </p>
      ) : reservations.length === 0 ? (
        <p className="text-zinc-400">
          {showDeletedView
            ? "Silinen rezervasyon bulunmuyor."
            : isArchive
              ? "Rezervasyon bulunmuyor."
              : "Bugün ve sonrası için rezervasyon bulunmuyor. Geçmiş kayıtlar arşivde."}
        </p>
      ) : filteredReservations.length === 0 ? (
        <p className="text-zinc-400">
          Seçili filtreye uygun rezervasyon bulunamadı.
        </p>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {filteredReservations.map((reservation) => (
              <article
                key={reservation.id}
                role="link"
                tabIndex={0}
                onClick={() => router.push(reservationPrimaryHref(reservation))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    router.push(reservationPrimaryHref(reservation));
                  }
                }}
                className={`cursor-pointer rounded-2xl border p-4 transition-colors ${getReservationListSurfaceClass(reservation)}`}
              >
                <ReservationTitle reservation={reservation} />
                <dl className="mt-4 space-y-2 text-sm">
                  <Row
                    label="Tarih"
                    value={
                      reservation.status === "taslak" &&
                      reservation.items.length === 0
                        ? "—"
                        : formatReservationListShootDate(reservation.items)
                    }
                  />
                  <Row
                    label="Paket"
                    value={
                      reservation.status === "taslak" &&
                      reservation.items.length === 0 ? (
                        "Taslak — paket seçilmedi"
                      ) : (
                      <ColoredSegments
                        segments={getReservationListPackageSegments(
                          reservation.items,
                        )}
                        separator=", "
                      />
                      )
                    }
                  />
                  <Row
                    label="Çekim Yeri"
                    value={
                      reservation.status === "taslak" &&
                      reservation.items.length === 0
                        ? "—"
                        : formatReservationListLocation(reservation.items)
                    }
                  />
                  <Row
                    label="Aşama"
                    value={
                      reservation.status === "taslak" ? (
                        RESERVATION_STATUS_LABELS.taslak
                      ) : (
                      <ColoredSegments
                        segments={getReservationListStageSegments(reservation)}
                        separator=" · "
                      />
                      )
                    }
                  />
                  {reservation.deletedAt ? (
                    <Row
                      label="Silinme"
                      value={format(
                        new Date(reservation.deletedAt),
                        "d MMM yyyy HH:mm",
                        { locale: tr },
                      )}
                    />
                  ) : null}
                </dl>
                <div
                  className="mt-4 flex gap-4 border-t border-white/5 pt-4 text-sm"
                  onClick={(event) => event.stopPropagation()}
                >
                  {reservation.status === "taslak" ? (
                    <Link
                      href={reservationPrimaryHref(reservation)}
                      className="font-medium text-amber-200 hover:text-amber-100"
                    >
                      Taslağı Aç
                    </Link>
                  ) : (
                  <Link
                    href={detailHref(reservation.id)}
                    className="font-medium text-white hover:text-zinc-200"
                  >
                    Özet
                  </Link>
                  )}
                  {reservation.deletedAt ? (
                    <button
                      type="button"
                      onClick={() => handleRestore(reservation.id)}
                      className="text-emerald-300 hover:text-emerald-200"
                    >
                      Geri Getir
                    </button>
                  ) : isReservationManageable(reservation) ? (
                    <>
                      {reservation.status !== "taslak" ? (
                      <Link
                        href={`/admin/rezervasyonlar/${reservation.id}/duzenle`}
                        className="text-zinc-400 hover:text-white"
                      >
                        Düzenle
                      </Link>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleDelete(reservation.id)}
                        className="inline-flex items-center gap-1 text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" />
                        Sil
                      </button>
                    </>
                  ) : null}
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-white/10 md:block">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#0f0f0f] text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Çift</th>
                  <th className="px-4 py-3 font-medium">Tarih</th>
                  <th className="px-4 py-3 font-medium">Paket · Tür</th>
                  <th className="px-4 py-3 font-medium">Çekim Yeri</th>
                  <th className="px-4 py-3 font-medium">Aşama</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody>
                {filteredReservations.map((reservation) => (
                  <tr
                    key={reservation.id}
                    className={`cursor-pointer border-t border-white/5 transition-colors hover:brightness-110 ${getReservationListSurfaceClass(reservation)}`}
                    onClick={() =>
                      router.push(reservationPrimaryHref(reservation))
                    }
                  >
                    <td className="px-4 py-3">
                      <ReservationTitle reservation={reservation} />
                    </td>
                    <td className="px-4 py-3 text-zinc-300">
                      {reservation.status === "taslak" &&
                      reservation.items.length === 0
                        ? "—"
                        : formatReservationListShootDate(reservation.items)}
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      {reservation.status === "taslak" &&
                      reservation.items.length === 0 ? (
                        <span className="text-zinc-500">
                          Taslak — paket seçilmedi
                        </span>
                      ) : (
                        <ColoredSegments
                          segments={getReservationListPackageSegments(
                            reservation.items,
                          )}
                          separator=", "
                        />
                      )}
                    </td>
                    <td className="px-4 py-3 text-zinc-300">
                      {reservation.status === "taslak" &&
                      reservation.items.length === 0
                        ? "—"
                        : formatReservationListLocation(reservation.items)}
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      {reservation.status === "taslak" ? (
                        <span className="text-amber-200">
                          {RESERVATION_STATUS_LABELS.taslak}
                        </span>
                      ) : (
                        <ColoredSegments
                          segments={getReservationListStageSegments(
                            reservation,
                          )}
                          separator=" · "
                        />
                      )}
                    </td>
                    <td
                      className="px-4 py-3"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <div className="flex items-center gap-3">
                        {reservation.status === "taslak" ? (
                          <Link
                            href={reservationPrimaryHref(reservation)}
                            className="font-medium text-amber-200 hover:text-amber-100"
                          >
                            Taslağı Aç
                          </Link>
                        ) : (
                          <Link
                            href={detailHref(reservation.id)}
                            className="font-medium text-white hover:text-zinc-200"
                          >
                            Özet
                          </Link>
                        )}
                        {reservation.deletedAt ? (
                          <button
                            type="button"
                            onClick={() => handleRestore(reservation.id)}
                            className="text-emerald-300 hover:text-emerald-200"
                          >
                            Geri Getir
                          </button>
                        ) : isReservationManageable(reservation) ? (
                          <>
                            {reservation.status !== "taslak" ? (
                              <Link
                                href={`/admin/rezervasyonlar/${reservation.id}/duzenle`}
                                className="text-zinc-400 hover:text-white"
                              >
                                Düzenle
                              </Link>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => handleDelete(reservation.id)}
                              className="text-red-400 hover:text-red-300"
                              aria-label="Sil"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function ColoredSegments({
  segments,
  separator,
}: {
  segments: ReservationListColoredSegment[];
  separator: string;
}) {
  if (segments.length === 0) {
    return <span className="text-zinc-300">—</span>;
  }

  return (
    <>
      {segments.map((segment, index) => (
        <span key={`${segment.text}-${index}`}>
          {index > 0 ? (
            <span className="text-zinc-500">{separator}</span>
          ) : null}
          <span style={{ color: segment.color }}>{segment.text}</span>
        </span>
      ))}
    </>
  );
}

function Row({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="text-right text-zinc-300">{value}</dd>
    </div>
  );
}
