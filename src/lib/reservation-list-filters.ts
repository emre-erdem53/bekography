import { draftReservationDisplayName } from "@/lib/reservation-draft";
import { getShootTypeLabel } from "@/lib/reservation-product-snapshot";
import { scheduleSortKey } from "@/lib/schedule-sort";
import type { PaymentType } from "@/lib/constants";

/** Türkiye takvimine göre bugün (YYYY-MM-DD); sunucu saat diliminden bağımsız. */
export function getTodayKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function dateKey(value: string | Date): string {
  return typeof value === "string"
    ? value.slice(0, 10)
    : value.toISOString().slice(0, 10);
}

function shiftDays(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return dateKey(date);
}

function shiftMonths(key: string, months: number): string {
  const [year, month, day] = key.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return dateKey(
    new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))),
  );
}

export type FilterableReservation = {
  brideName: string;
  brideFirstName?: string;
  brideLastName?: string;
  bridePhone?: string;
  groomName: string;
  groomFirstName?: string;
  groomLastName?: string;
  groomPhone?: string;
  status: string;
  createdAt?: string;
  totalPrice?: number;
  discountAmount?: number;
  discountEnabled?: boolean;
  installments?: { amount: number; dueDate: string; paidAt: string | null }[];
  items: {
    shootDate: string;
    startTime?: string | null;
    departureTime?: string | null;
    readyTime?: string | null;
    location: string;
    paymentType?: PaymentType;
    shootType: {
      label: string;
      package: {
        title: string;
        serviceArea: { id?: string; title: string };
      };
    };
  }[];
};

export type MediaFilter = "all" | "Fotoğraf" | "Video" | "Fotoğraf + Video";
export type PaymentStatusFilter = "all" | "paid" | "due" | "overdue";

export type ReservationFilters = {
  from: string;
  to: string;
  services: string[];
  media: MediaFilter;
  paymentStatus: PaymentStatusFilter;
  paymentType: "all" | PaymentType;
};

export const EMPTY_FILTERS: ReservationFilters = {
  from: "",
  to: "",
  services: [],
  media: "all",
  paymentStatus: "all",
  paymentType: "all",
};

export function countActiveFilters(filters: ReservationFilters): number {
  return [
    Boolean(filters.from || filters.to),
    filters.services.length > 0,
    filters.media !== "all",
    filters.paymentStatus !== "all",
    filters.paymentType !== "all",
  ].filter(Boolean).length;
}

export function buildDatePresets(
  today: string,
): Array<{ label: string; from: string; to: string }> {
  const [year, month] = today.split("-").map(Number);
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monthEnd = dateKey(new Date(Date.UTC(year, month, 0)));
  return [
    { label: "Bugün", from: today, to: today },
    { label: "Bu hafta", from: today, to: shiftDays(today, 6 - weekday) },
    { label: "Bu ay", from: today, to: monthEnd },
    { label: "Önümüzdeki 30 gün", from: today, to: shiftDays(today, 30) },
    { label: "Önümüzdeki 3 ay", from: today, to: shiftMonths(today, 3) },
    { label: "Yıl sonuna kadar", from: today, to: `${year}-12-31` },
    {
      label: "Gelecek yıl",
      from: `${year + 1}-01-01`,
      to: `${year + 1}-12-31`,
    },
  ];
}

function matchesPaymentStatus(
  reservation: FilterableReservation,
  status: PaymentStatusFilter,
  today: string,
): boolean {
  if (status === "all") return true;
  if (reservation.status === "taslak") return false;
  const rows = reservation.installments ?? [];
  const payable =
    (reservation.totalPrice ?? 0) -
    (reservation.discountEnabled ? (reservation.discountAmount ?? 0) : 0);
  const paid = rows.reduce(
    (sum, row) => (row.paidAt ? sum + row.amount : sum),
    0,
  );
  if (status === "paid") return paid >= payable;
  if (status === "due") return paid < payable;
  return rows.some((row) => !row.paidAt && dateKey(row.dueDate) < today);
}

function matchesQuery(reservation: FilterableReservation, query: string) {
  const text = query.trim().toLocaleLowerCase("tr");
  if (!text) return true;
  const haystack = [
    reservation.brideName,
    reservation.brideFirstName,
    reservation.brideLastName,
    reservation.groomName,
    reservation.groomFirstName,
    reservation.groomLastName,
    ...reservation.items.flatMap((item) => [
      item.location,
      item.shootType.package.title,
      item.shootType.package.serviceArea.title,
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("tr");
  if (haystack.includes(text)) return true;

  // Telefon: "0532 111" ve "+90 532 111" yazımları da bulunur.
  if (!/^[\d\s+()-]+$/.test(text)) return false;
  const digits = text.replace(/\D/g, "").replace(/^(0090|90(?=5)|0)/, "");
  return (
    digits.length >= 3 &&
    [reservation.bridePhone, reservation.groomPhone].some((phone) =>
      phone?.replace(/\D/g, "").includes(digits),
    )
  );
}

/** Çekimle ilgili ölçütler aynı çekimde birlikte aranır (tarih + hizmet + tür). */
export function matchesReservationFilters(
  reservation: FilterableReservation,
  filters: ReservationFilters,
  query: string,
  today: string,
): boolean {
  if (!matchesQuery(reservation, query)) return false;
  if (!matchesPaymentStatus(reservation, filters.paymentStatus, today)) {
    return false;
  }

  const hasItemFilter =
    filters.from ||
    filters.to ||
    filters.services.length > 0 ||
    filters.media !== "all" ||
    filters.paymentType !== "all";
  if (!hasItemFilter) return true;

  return reservation.items.some((item) => {
    const date = dateKey(item.shootDate);
    return (
      (!filters.from || date >= filters.from) &&
      (!filters.to || date <= filters.to) &&
      (filters.services.length === 0 ||
        filters.services.includes(item.shootType.package.serviceArea.title)) &&
      (filters.media === "all" ||
        getShootTypeLabel(item.shootType.label) === filters.media) &&
      (filters.paymentType === "all" ||
        item.paymentType === filters.paymentType)
    );
  });
}

export type ReservationSortMode = "shoot" | "shoot-desc" | "created" | "alpha";

export function isReservationSortMode(
  value: string | null,
): value is ReservationSortMode {
  return ["shoot", "shoot-desc", "created", "alpha"].includes(value ?? "");
}

/**
 * `upcomingFrom` verilirse sipariş, sıradaki (geçmemiş) çekimine göre dizilir.
 * Çekimi olmayan taslaklar her iki yönde de sonda kalır.
 */
export function sortReservationList<T extends FilterableReservation>(
  reservations: T[],
  mode: ReservationSortMode,
  upcomingFrom?: string,
): T[] {
  if (mode === "created") {
    return [...reservations].sort((a, b) =>
      (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
    );
  }
  if (mode === "alpha") {
    return [...reservations].sort((a, b) =>
      draftReservationDisplayName(a).localeCompare(
        draftReservationDisplayName(b),
        "tr",
      ),
    );
  }

  const direction = mode === "shoot" ? 1 : -1;
  return reservations
    .map((reservation) => {
      const keys = reservation.items
        .filter(
          (item) => !upcomingFrom || dateKey(item.shootDate) >= upcomingFrom,
        )
        .map(scheduleSortKey)
        .sort();
      return { reservation, key: keys[0] ?? null };
    })
    .sort((a, b) => {
      if (a.key === null || b.key === null) {
        return Number(a.key === null) - Number(b.key === null);
      }
      return a.key.localeCompare(b.key) * direction;
    })
    .map(({ reservation }) => reservation);
}
