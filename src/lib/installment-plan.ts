import { addMonths, format } from "date-fns";
import { parseDateOnlyInput } from "@/lib/date-only";
import type { PaymentType } from "@/lib/constants";

export type PlanInstallment = {
  amount: number;
  dueDate: string;
  /** ISO tarih; ödeme alındıysa dolu. */
  paidAt?: string | null;
};

/** Ödeme tipine göre varsayılan vade sayısı: taksitli 3, vadeli 2, peşin 1. */
export function defaultInstallmentCount(paymentTypes: PaymentType[]): number {
  if (paymentTypes.includes("taksitli")) return 3;
  if (paymentTypes.includes("vadeli")) return 2;
  return 1;
}

function todayInput(): string {
  return format(new Date(), "yyyy-MM-dd");
}

/** Bugünden (veya verilen başlangıçtan) itibaren her ayın aynı günü. */
export function monthlyDueDate(index: number, startInput?: string): string {
  const start = startInput ? parseDateOnlyInput(startInput) : parseDateOnlyInput(todayInput());
  return format(addMonths(start, index), "yyyy-MM-dd");
}

/**
 * Boş vade tarihlerini doldurur: ilk vade bugün (veya girilmiş ilk vade
 * tarihi), sonrakiler her ayın aynı günü. Ay sonu taşmalarında (31 Ocak →
 * 28 Şubat) sonraki aylar yine ilk vadenin gününe döner.
 */
export function fillMissingDueDates(rows: PlanInstallment[]): PlanInstallment[] {
  const anchor = rows[0]?.dueDate || monthlyDueDate(0);
  return rows.map((row, index) =>
    row.dueDate ? row : { ...row, dueDate: monthlyDueDate(index, anchor) },
  );
}

function isPaid(row: PlanInstallment) {
  return Boolean(row.paidAt);
}

/**
 * Ödenmiş vadeler (ve `fixedIndex` verilmişse o vade) sabit kalır;
 * kalan tutar diğer vadelere eşit bölünür. Kuruş farkı son vadeye eklenir.
 */
export function rebalanceInstallments(
  rows: PlanInstallment[],
  total: number,
  fixedIndex?: number,
): PlanInstallment[] {
  const safeTotal = Math.max(0, Math.round(total));
  const fixedSum = rows.reduce(
    (sum, row, index) =>
      isPaid(row) || index === fixedIndex ? sum + row.amount : sum,
    0,
  );
  const adjustable = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row, index }) => !isPaid(row) && index !== fixedIndex)
    .map(({ index }) => index);

  if (adjustable.length === 0) return rows;

  const remaining = Math.max(0, safeTotal - fixedSum);
  const base = Math.floor(remaining / adjustable.length);
  const remainder = remaining - base * adjustable.length;
  const lastAdjustable = adjustable[adjustable.length - 1];

  return rows.map((row, index) => {
    if (!adjustable.includes(index)) return row;
    return {
      ...row,
      amount: index === lastAdjustable ? base + remainder : base,
    };
  });
}

/** Vade sayısını en az `minCount`'a çıkarır, tarihleri doldurur ve tutarları dengeler. */
export function ensureInstallmentPlan(
  rows: PlanInstallment[],
  total: number,
  minCount: number,
): PlanInstallment[] {
  const next = [...rows];
  while (next.length < minCount) {
    next.push({ amount: 0, dueDate: "", paidAt: null });
  }
  // Hepsi ödenmişken toplam arttıysa fark kaybolmasın: yeni vade aç.
  if (next.every(isPaid) && total > sumPaidInstallments(next)) {
    next.push({ amount: 0, dueDate: "", paidAt: null });
  }
  return rebalanceInstallments(fillMissingDueDates(next), total);
}

export function addInstallmentRow(
  rows: PlanInstallment[],
  total: number,
): PlanInstallment[] {
  return ensureInstallmentPlan(rows, total, rows.length + 1);
}

export function removeInstallmentRow(
  rows: PlanInstallment[],
  index: number,
  total: number,
): PlanInstallment[] {
  return rebalanceInstallments(
    rows.filter((_, i) => i !== index),
    total,
  );
}

export function sumPaidInstallments(rows: PlanInstallment[]): number {
  return rows.reduce((sum, row) => (isPaid(row) ? sum + row.amount : sum), 0);
}
