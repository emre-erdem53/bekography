"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import type { ReservationStatus } from "@prisma/client";
import { ChevronDown, Trash2 } from "lucide-react";
import { ReservationStatusFilters } from "@/components/admin/reservation-status-filters";
import {
  deleteReservation,
  restoreReservation,
} from "@/components/admin/reservation-status-actions";
import { matchesReservationNameQuery } from "@/lib/reservation-admin-filters";
import { buildAdminListHref } from "@/lib/admin-list-navigation";
import {
  formatReservationListLocation,
  formatReservationListShootDate,
  getReservationListPackageSegments,
  getReservationListStageSegments,
  reservationMatchesWorkflowStage,
  type ReservationListColoredSegment,
} from "@/lib/reservation-list";
import { RESERVATION_STATUS_LABELS } from "@/lib/constants";
import { draftReservationDisplayName } from "@/lib/reservation-draft";
import { resolvePersonFirstName } from "@/lib/reservation-utils";
import { getCurrentReservationYear } from "@/lib/reservation-year";
import type { TrackingWorkflowStageId } from "@/lib/tracking-workflow";

type ReservationItem = {
  id: string;
  shootDate: string;
  startTime?: string | null;
  departureTime?: string | null;
  readyTime?: string | null;
  location: string;
  productSnapshot: unknown;
  shootType: {
    label: string;
    package: {
      title: string;
      serviceArea: { title: string; accentColor?: string };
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
  items: ReservationItem[];
};

type YearOption = {
  year: number;
  count: number;
};

type SortMode = "shoot" | "created" | "alpha";

const SORT_OPTIONS: Array<{ value: SortMode; label: string }> = [
  { value: "shoot", label: "Çekim tarihi ve saati" },
  { value: "created", label: "Rezervasyon tarihi" },
  { value: "alpha", label: "Alfabetik" },
];

const SORT_STORAGE_KEY = "bekography-admin-reservation-sort";

function earliestShootKey(reservation: Reservation): string {
  const keys = reservation.items.map((item) => {
    const date = String(item.shootDate).slice(0, 10);
    const time =
      item.startTime || item.departureTime || item.readyTime || "99:99";
    return `${date} ${time}`;
  });
  return keys.sort()[0] ?? "9999-99-99";
}

function sortReservations(
  reservations: Reservation[],
  mode: SortMode,
): Reservation[] {
  const sorted = [...reservations];
  if (mode === "created") {
    // En yeni oluşturulan en üstte.
    sorted.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  } else if (mode === "alpha") {
    sorted.sort((a, b) =>
      draftReservationDisplayName(a).localeCompare(
        draftReservationDisplayName(b),
        "tr",
      ),
    );
  } else {
    sorted.sort((a, b) =>
      earliestShootKey(a).localeCompare(earliestShootKey(b)),
    );
  }
  return sorted;
}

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

export function ReservationsAdminClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentYear = getCurrentReservationYear();
  const selectedYear = Number(searchParams.get("year")) || currentYear;
  const showDeletedView = searchParams.get("view") === "silinenler";
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [yearOptions, setYearOptions] = useState<YearOption[]>([
    { year: currentYear, count: 0 },
  ]);
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState<TrackingWorkflowStageId | null>(
    null,
  );
  const [nameQuery, setNameQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("shoot");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SORT_STORAGE_KEY);
      if (stored === "shoot" || stored === "created" || stored === "alpha") {
        setSortMode(stored);
      }
    } catch {
      // depolama erişilemezse varsayılan sıralama kullanılır
    }
  }, []);

  function handleSortChange(mode: SortMode) {
    setSortMode(mode);
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, mode);
    } catch {
      // yok say
    }
  }

  const filteredReservations = useMemo(() => {
    const filtered = reservations.filter((reservation) => {
      if (
        !showDeletedView &&
        stageFilter &&
        !reservationMatchesWorkflowStage(reservation, stageFilter)
      ) {
        return false;
      }
      return matchesReservationNameQuery(
        {
          brideName: reservation.brideName,
          brideFirstName: reservation.brideFirstName,
          groomName: reservation.groomName,
          groomFirstName: reservation.groomFirstName,
        },
        nameQuery,
      );
    });
    return sortReservations(filtered, sortMode);
  }, [reservations, stageFilter, nameQuery, showDeletedView, sortMode]);

  useEffect(() => {
    setLoading(true);
    setStageFilter(null);
    setNameQuery("");
    const params = new URLSearchParams({ year: String(selectedYear) });
    if (showDeletedView) {
      params.set("view", "silinenler");
    }
    fetch(`/api/admin/reservations?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setReservations(data);
          return;
        }
        setReservations(data.reservations ?? []);
        if (Array.isArray(data.yearOptions)) {
          const options = data.yearOptions as YearOption[];
          if (!options.some((option) => option.year === selectedYear)) {
            setYearOptions(
              [
                ...options,
                { year: selectedYear, count: data.reservations?.length ?? 0 },
              ].sort((a, b) => b.year - a.year),
            );
          } else {
            setYearOptions(options);
          }
        }
      })
      .finally(() => setLoading(false));
  }, [selectedYear, showDeletedView]);

  function handleYearChange(year: number) {
    const href = buildAdminListHref("/admin/rezervasyonlar", {
      year,
      view: showDeletedView ? "silinenler" : undefined,
      currentYear,
    });
    router.push(href);
  }

  const deletedViewHref = buildAdminListHref("/admin/rezervasyonlar", {
    year: selectedYear,
    view: "silinenler",
    currentYear,
  });
  const activeViewHref = buildAdminListHref("/admin/rezervasyonlar", {
    year: selectedYear,
    currentYear,
  });

  const selectedYearCount =
    yearOptions.find((option) => option.year === selectedYear)?.count ??
    reservations.length;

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
              {showDeletedView ? "Silinen Rezervasyonlar" : "Rezervasyonlar"}
            </h1>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium tabular-nums text-zinc-300">
                {selectedYearCount}{" "}
                {showDeletedView ? "silinen rezervasyon" : "rezervasyon"}
              </span>
            </div>
          </div>
          <p className="mt-1 text-sm text-zinc-400">
            {showDeletedView
              ? "Silinen rezervasyonları görüntüleyin ve geri getirin"
              : selectedYear < currentYear
                ? `${selectedYear} yılına ait aktif rezervasyonlar`
                : "Aktif ve tamamlanan rezervasyonları yönetin"}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {showDeletedView ? (
            <Link
              href={activeViewHref}
              className="inline-flex w-full items-center justify-center rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/10 sm:w-auto"
            >
              Aktif Liste
            </Link>
          ) : (
            <>
              <Link
                href={deletedViewHref}
                className="inline-flex w-full items-center justify-center rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/10 sm:w-auto"
              >
                Silinenler
              </Link>
              <Link
                href="/admin/rezervasyonlar/yeni"
                className="inline-flex w-full items-center justify-center rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black sm:w-auto"
              >
                Yeni Rezervasyon
              </Link>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Rezervasyon yılı"
          className="flex gap-1.5 overflow-x-auto pb-1"
        >
          {[...yearOptions]
            .sort((a, b) => a.year - b.year)
            .map((option) => {
              const active = option.year === selectedYear;
              return (
                <button
                  key={option.year}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleYearChange(option.year)}
                  className={`shrink-0 rounded-xl border px-3.5 py-1.5 text-sm font-medium tabular-nums transition ${
                    active
                      ? "border-white bg-white text-black"
                      : "border-white/10 bg-[#141414] text-zinc-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  {option.year}
                  <span
                    className={`ml-1.5 text-xs ${active ? "text-black/60" : "text-zinc-500"}`}
                  >
                    {option.count}
                  </span>
                </button>
              );
            })}
        </div>
        <div className="relative shrink-0">
          <select
            value={sortMode}
            onChange={(event) => handleSortChange(event.target.value as SortMode)}
            aria-label="Sıralama"
            className="w-full appearance-none rounded-xl border border-white/10 bg-[#141414] py-1.5 pl-3 pr-8 text-sm text-white outline-none focus:border-white/30 sm:w-auto"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                Sırala: {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
            aria-hidden
          />
        </div>
      </div>

      {!loading && reservations.length > 0 && !showDeletedView ? (
        <ReservationStatusFilters
          reservations={reservations}
          stageFilter={stageFilter}
          nameQuery={nameQuery}
          onStageFilterChange={setStageFilter}
          onNameQueryChange={setNameQuery}
          onClearFilters={() => {
            setStageFilter(null);
            setNameQuery("");
          }}
        />
      ) : null}

      {!loading && reservations.length > 0 && showDeletedView ? (
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-zinc-400">
            Gelin veya damat adı
          </span>
          <input
            type="search"
            value={nameQuery}
            onChange={(event) => setNameQuery(event.target.value)}
            placeholder="Ad veya soyad yazın..."
            className="w-full rounded-xl border border-white/10 bg-black px-4 py-3 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-white/30"
          />
        </label>
      ) : null}

      {loading ? (
        <p className="text-zinc-400">Yükleniyor...</p>
      ) : reservations.length === 0 ? (
        <p className="text-zinc-400">
          {showDeletedView
            ? "Silinen rezervasyon bulunmuyor."
            : selectedYear < currentYear
              ? `${selectedYear} yılı için rezervasyon bulunmuyor.`
              : "Rezervasyon bulunmuyor."}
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

function CoupleNames({
  brideFirstName,
  brideName,
  groomFirstName,
  groomName,
}: {
  brideFirstName?: string;
  brideName: string;
  groomFirstName?: string;
  groomName: string;
}) {
  const bride = resolvePersonFirstName(brideFirstName, brideName);
  const groom = resolvePersonFirstName(groomFirstName, groomName);

  return (
    <div className="text-white">
      <p>{bride}</p>
      <p className="text-zinc-400">{groom}</p>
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
