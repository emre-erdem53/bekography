"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import { AlertTriangle, Check, Plus, X } from "lucide-react";
import { nanoid } from "nanoid";
import { formatPrice, OUTDOOR_DEFAULT_ARRIVAL_TIME, OUTDOOR_DEFAULT_DEPARTURE_TIME, RESERVATION_STATUS_LABELS } from "@/lib/constants";
import { toDateInputValue } from "@/lib/date-only";
import {
  formatMoneyInputValue,
  parseMoneyInput,
} from "@/lib/money-input";
import { usePaymentTypeCopy } from "@/components/site-settings-provider";
import { usesInstallmentPricing, type PaymentType } from "@/lib/constants";
import type { ServiceAreaData } from "@/lib/package-types";
import {
  emptyPostShootSnapshot,
  isOutdoorScheduleType,
  normalizePostShootSnapshotForSubmit,
  parsePostShootSnapshot,
  syncPostShootWithItems,
  type PostShootSnapshot,
} from "@/lib/post-shoot";
import { findShootTypeContext } from "@/lib/shoot-type-context";
import { ReservationPackageStageTagsEditor } from "@/components/admin/reservation-package-stage-tags-editor";
import { PhoneInput } from "@/components/forms/phone-input";
import { PersonNameInput } from "@/components/forms/person-name-input";
import {
  emptyItemWorkflowStageTags,
  type ItemWorkflowStageTags,
} from "@/lib/item-workflow-stage-tags";
import {
  calculateCancellationFeeAtRate,
  calculateCancellationFeeMax,
  CANCELLATION_FEE_RATE_FORCE_MAJEURE,
  CANCELLATION_POLICY,
  describeCancellationFeeRate,
  getEarliestShootDateInput,
  resolveCancellationFeeRate,
} from "@/lib/cancellation-fee";
import { isValidTurkishMobilePhone, normalizeTurkishMobileForStorage } from "@/lib/phone-utils";
import { enforcePersonNamePartInput } from "@/lib/person-name-input";
import {
  formatCoupleName,
  joinPersonName,
  parseRequestCustomerName,
  splitPersonName,
} from "@/lib/reservation-utils";
import {
  formatShootDateConflictSummary,
  resolveItemTimeRange,
  timeRangesOverlap,
  type ShootDateConflict,
} from "@/lib/reservations";
import {
  hasMeaningfulDraftContent,
  isReservationDraftPayload,
} from "@/lib/reservation-draft";
import {
  addInstallmentRow,
  defaultInstallmentCount,
  ensureInstallmentPlan,
  rebalanceInstallments,
  removeInstallmentRow,
  sumPaidInstallments,
  type PlanInstallment,
} from "@/lib/installment-plan";
import {
  isAdditionalPackageBundleDiscountEligible,
  SECOND_PACKAGE_DISCOUNT_RATE,
  type CartDiscountItem,
} from "@/lib/cart-bundle-discount";
import { sortBySchedule } from "@/lib/schedule-sort";
import {
  ReservationTrackingAdmin,
  type ReservationTrackingMeta,
} from "@/components/admin/reservation-tracking-admin";
import { ReservationPresetControls } from "@/components/admin/reservation-preset-controls";
import {
  pickItemPreset,
  type ReservationPresetMap,
  type ReservationPresetSection,
} from "@/lib/reservation-presets";

const TIME_STEP_SECONDS = 900;
const DEFAULT_READY_TIME = "12:30";

function snapTimeToQuarterHour(value: string): string {
  if (!value) return value;

  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return value;

  let hours = Number(match[1]);
  let minutes = Number(match[2]);
  let snapped = Math.round(minutes / 15) * 15;

  if (snapped === 60) {
    hours = (hours + 1) % 24;
    snapped = 0;
  }

  return `${String(hours).padStart(2, "0")}:${String(snapped).padStart(2, "0")}`;
}

type SelectedItem = {
  itemKey: string;
  shootTypeId: string;
  packageId: string;
  packageTitle: string;
  serviceAreaId: string;
  serviceAreaSlug: string;
  serviceAreaTitle: string;
  paymentType: PaymentType;
  unitPrice: number;
  label: string;
  accentColor: string;
  shootDate: string;
  shootContent: string;
  readyTime: string;
  location: string;
  agreedUnitPrice: number;
  departureTime: string;
  arrivalTime: string;
  startTime: string;
  endTime: string;
};

type Installment = PlanInstallment;

function hasPartialPayment(items: SelectedItem[]) {
  return items.some((item) => item.paymentType !== "pesin");
}

function classifyScheduleConflicts(
  existingConflicts: ShootDateConflict[],
  items: SelectedItem[],
  serviceAreas: ServiceAreaData[],
): { timeOverlaps: ShootDateConflict[]; sameDayOnly: ShootDateConflict[] } {
  const timeOverlaps: ShootDateConflict[] = [];
  const sameDayOnly: ShootDateConflict[] = [];

  for (const conflict of existingConflicts) {
    const proposedForDay = items.filter(
      (item) => item.shootDate === conflict.date,
    );

    const proposedMissingTimes = proposedForDay.some((item) => {
      const context = findShootTypeContext(serviceAreas, item.shootTypeId);
      const isOutdoor = isOutdoorScheduleType(
        context?.serviceArea.scheduleType,
      );
      return (
        resolveItemTimeRange({
          isOutdoor,
          departureTime: item.departureTime,
          arrivalTime: item.arrivalTime,
          startTime: item.startTime,
          endTime: item.endTime,
        }) === null
      );
    });

    const hasOverlap = conflict.reservations.some((reservation) =>
      reservation.items.some((existingItem) => {
        const existingRange = resolveItemTimeRange(existingItem);
        if (!existingRange) return false;
        return proposedForDay.some((item) => {
          const context = findShootTypeContext(serviceAreas, item.shootTypeId);
          const isOutdoor = isOutdoorScheduleType(
            context?.serviceArea.scheduleType,
          );
          const proposedRange = resolveItemTimeRange({
            isOutdoor,
            departureTime: item.departureTime,
            arrivalTime: item.arrivalTime,
            startTime: item.startTime,
            endTime: item.endTime,
          });
          if (!proposedRange) return false;
          return timeRangesOverlap(existingRange, proposedRange);
        });
      }),
    );

    if (hasOverlap || proposedMissingTimes) {
      timeOverlaps.push({ ...conflict, kind: "time_overlap" });
    } else {
      sameDayOnly.push({ ...conflict, kind: "same_day" });
    }
  }

  return { timeOverlaps, sameDayOnly };
}

/** Yeni eklenen paketlere, varsa kayıtlı süreç etiketlerini yerleştirir. */
function seedStageTagsFromPresets(
  postShoot: PostShootSnapshot,
  newItems: SelectedItem[],
  presets: ReservationPresetMap,
): PostShootSnapshot {
  const seeded = newItems.flatMap((item) => {
    const tags = presets[item.shootTypeId]?.tags;
    return tags ? [[item.itemKey, structuredClone(tags)] as const] : [];
  });
  if (seeded.length === 0) return postShoot;
  return {
    ...postShoot,
    itemStageTags: {
      ...postShoot.itemStageTags,
      ...Object.fromEntries(seeded),
    },
  };
}

function isActiveRecord(value: unknown): boolean {
  return (value as { isActive?: boolean }).isActive !== false;
}

/**
 * Otomatik paket indirimi: dış çekim/düğün salonu paketi varsa en pahalı
 * paket tam fiyat, diğerlerine %10. Fiyatı zaten liste fiyatının %90'ı veya
 * altına girilmiş paketlere (talepten indirimli gelmiş olabilir) tekrar
 * indirim uygulanmaz.
 */
function computeBundleDiscount(
  items: SelectedItem[],
  serviceAreas: ServiceAreaData[],
): number {
  if (items.length < 2 || serviceAreas.length === 0) return 0;
  const discountItems: CartDiscountItem[] = items.map((item) => {
    const context = findShootTypeContext(serviceAreas, item.shootTypeId);
    return {
      cashPrice: item.agreedUnitPrice,
      installmentPrice: item.agreedUnitPrice,
      scheduleType: context?.serviceArea.scheduleType,
      areaSlug: item.serviceAreaSlug,
      isCompanionOnly: context?.serviceArea.isCompanionOnly,
    };
  });

  return items.reduce((sum, item, index) => {
    if (!isAdditionalPackageBundleDiscountEligible(index, discountItems)) {
      return sum;
    }
    const context = findShootTypeContext(serviceAreas, item.shootTypeId);
    const listPrice = context
      ? usesInstallmentPricing(item.paymentType)
        ? context.shootType.installmentPrice
        : context.shootType.cashPrice
      : item.agreedUnitPrice;
    const alreadyDiscounted =
      item.agreedUnitPrice <=
      Math.round(listPrice * (1 - SECOND_PACKAGE_DISCOUNT_RATE));
    if (alreadyDiscounted) return sum;
    return sum + Math.round(item.agreedUnitPrice * SECOND_PACKAGE_DISCOUNT_RATE);
  }, 0);
}

type ReservationFormProps = {
  reservationId?: string;
};

export function ReservationForm({ reservationId }: ReservationFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestId = searchParams.get("requestId");
  const prefillDateParam = searchParams.get("date");
  const isEditing = Boolean(reservationId);
  const { labels: paymentLabels } = usePaymentTypeCopy();

  const [brideFirstName, setBrideFirstName] = useState("");
  const [brideLastName, setBrideLastName] = useState("");
  const [brideTc, setBrideTc] = useState("");
  const [bridePhone, setBridePhone] = useState("");
  const [groomFirstName, setGroomFirstName] = useState("");
  const [groomLastName, setGroomLastName] = useState("");
  const [groomTc, setGroomTc] = useState("");
  const [groomPhone, setGroomPhone] = useState("");
  const [totalPrice, setTotalPrice] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [discountEnabled, setDiscountEnabled] = useState(false);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<SelectedItem[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([
    { amount: 0, dueDate: "" },
  ]);
  const [postShoot, setPostShoot] = useState<PostShootSnapshot>(
    emptyPostShootSnapshot(),
  );
  const [serviceAreas, setServiceAreas] = useState<ServiceAreaData[]>([]);
  const [trackingMeta, setTrackingMeta] =
    useState<ReservationTrackingMeta | null>(null);
  const [presets, setPresets] = useState<ReservationPresetMap>({});
  const [existingDateConflicts, setExistingDateConflicts] = useState<
    ShootDateConflict[]
  >([]);
  const [allowDateConflicts, setAllowDateConflicts] = useState(false);
  const { timeOverlaps, sameDayOnly } = useMemo(
    () =>
      classifyScheduleConflicts(existingDateConflicts, items, serviceAreas),
    [existingDateConflicts, items, serviceAreas],
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [loading, setLoading] = useState(true);
  const [totalPriceManual, setTotalPriceManual] = useState(false);
  const [defaultShootDate, setDefaultShootDate] = useState("");
  const [isDraft, setIsDraft] = useState(false);
  const [dirty, setDirty] = useState(false);
  const trackedItemsTotalRef = useRef<number | null>(null);
  const hydrateReadyRef = useRef(false);

  function markDirty() {
    if (hydrateReadyRef.current) setDirty(true);
  }

  const itemsTotal = useMemo(
    () => items.reduce((sum, item) => sum + item.agreedUnitPrice, 0),
    [items],
  );

  const installmentTotal = useMemo(
    () => installments.reduce((sum, row) => sum + row.amount, 0),
    [installments],
  );

  const effectiveDiscount = discountEnabled ? discountAmount : 0;
  const expectedPayable = totalPrice - effectiveDiscount;

  const earliestShootDate = useMemo(
    () => getEarliestShootDateInput(items.map((item) => item.shootDate)),
    [items],
  );

  const cancellationFeeRate = useMemo(
    () => resolveCancellationFeeRate(earliestShootDate),
    [earliestShootDate],
  );

  const cancellationFeeMax = useMemo(
    () => calculateCancellationFeeMax(totalPrice, earliestShootDate),
    [totalPrice, earliestShootDate],
  );

  const forceMajeureFee = calculateCancellationFeeAtRate(
    totalPrice,
    CANCELLATION_FEE_RATE_FORCE_MAJEURE,
  );

  const hasTaksitliPayment = useMemo(
    () => hasPartialPayment(items),
    [items],
  );

  const installmentMismatch = installmentTotal !== expectedPayable;

  const minInstallmentCount = hasTaksitliPayment ? 2 : 1;

  const paidInstallmentTotal = useMemo(
    () => sumPaidInstallments(installments),
    [installments],
  );
  const remainingBalance = expectedPayable - paidInstallmentTotal;

  const bundleDiscount = useMemo(
    () => computeBundleDiscount(items, serviceAreas),
    [items, serviceAreas],
  );

  const paymentTypesSignature = items.map((item) => item.paymentType).join(",");

  const itemKeysSignature = items.map((item) => item.itemKey).join(",");

  function addInstallment() {
    setInstallments((prev) => addInstallmentRow(prev, expectedPayable));
  }

  function removeInstallment(index: number) {
    setInstallments((prev) => {
      if (prev.length <= minInstallmentCount) return prev;
      return removeInstallmentRow(prev, index, expectedPayable);
    });
  }

  function updateInstallment(index: number, patch: Partial<Installment>) {
    setInstallments((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...patch };

      if (typeof patch.amount === "number") {
        return rebalanceInstallments(next, expectedPayable, index);
      }

      return next;
    });
  }

  function toggleInstallmentPaid(index: number) {
    setInstallments((prev) => {
      const next = [...prev];
      const row = next[index];
      next[index] = {
        ...row,
        paidAt: row.paidAt ? null : new Date().toISOString(),
      };
      return rebalanceInstallments(next, expectedPayable);
    });
    markDirty();
  }

  function applyPostShootSync(nextItems: SelectedItem[], forceReset = false) {
    if (serviceAreas.length === 0) return;
    if (
      forceReset &&
      postShoot.source === "manual" &&
      !window.confirm(
        "Bu rezervasyon için özelleştirilmiş etiketler paket incele etiketleriyle yeniden doldurulacak. Devam edilsin mi?",
      )
    ) {
      return;
    }
    setPostShoot((prev) =>
      syncPostShootWithItems(
        prev,
        nextItems.map((item) => ({
          shootTypeId: item.shootTypeId,
          serviceAreaTitle: item.serviceAreaTitle,
          itemKey: item.itemKey,
        })),
        serviceAreas,
        { forceReset },
      ),
    );
  }

  useEffect(() => {
    async function load() {
      const [packagesRes, loadedPresets] = await Promise.all([
        fetch("/api/admin/packages"),
        fetch("/api/admin/reservation-presets")
          .then((res) =>
            res.ok ? (res.json() as Promise<ReservationPresetMap>) : null,
          )
          .catch(() => null),
      ]);
      const presetMap = loadedPresets ?? {};
      setPresets(presetMap);
      if (!loadedPresets) {
        setError(
          "Kayıtlı paket ayarları yüklenemedi; paketler standart haliyle eklenecek. Sayfayı yenileyip tekrar deneyebilirsiniz.",
        );
      }
      const loadedServiceAreas =
        (await packagesRes.json()) as ServiceAreaData[];
      setServiceAreas(
        Array.isArray(loadedServiceAreas) ? loadedServiceAreas : [],
      );

      if (reservationId) {
        const reservationRes = await fetch(
          `/api/admin/reservations/${reservationId}`,
        );
        const reservation = await reservationRes.json();
        setIsDraft(reservation.status === "taslak");
        if (reservationRes.ok && reservation.status !== "taslak") {
          setTrackingMeta({
            trackingUrl: reservation.trackingUrl,
            status: reservation.status,
            completedAt: reservation.completedAt ?? null,
            statusHistory: reservation.statusHistory ?? [],
          });
        }

        if (isReservationDraftPayload(reservation.draftPayload)) {
          const draft = reservation.draftPayload;
          setBrideFirstName(enforcePersonNamePartInput(draft.brideFirstName));
          setBrideLastName(enforcePersonNamePartInput(draft.brideLastName));
          setBrideTc(draft.brideTc ?? "");
          setBridePhone(normalizeTurkishMobileForStorage(draft.bridePhone));
          setGroomFirstName(enforcePersonNamePartInput(draft.groomFirstName));
          setGroomLastName(enforcePersonNamePartInput(draft.groomLastName));
          setGroomTc(draft.groomTc ?? "");
          setGroomPhone(normalizeTurkishMobileForStorage(draft.groomPhone));
          setTotalPrice(draft.totalPrice);
          setTotalPriceManual(true);
          setDiscountAmount(draft.discountAmount);
          setDiscountEnabled(draft.discountEnabled);
          setNotes(draft.notes ?? "");
          setPostShoot(parsePostShootSnapshot(draft.postShoot));
          setItems(sortBySchedule(draft.items));
          setInstallments(
            draft.installments.length > 0
              ? draft.installments
              : [{ amount: 0, dueDate: "" }],
          );
        } else {
        const brideParts = splitPersonName(reservation.brideName);
        const groomParts = splitPersonName(reservation.groomName);
        setBrideFirstName(
          enforcePersonNamePartInput(
            reservation.brideFirstName || brideParts.firstName,
          ),
        );
        setBrideLastName(
          enforcePersonNamePartInput(
            reservation.brideLastName || brideParts.lastName,
          ),
        );
        setBrideTc(reservation.brideTc ?? "");
        setBridePhone(normalizeTurkishMobileForStorage(reservation.bridePhone));
        setGroomFirstName(
          enforcePersonNamePartInput(
            reservation.groomFirstName || groomParts.firstName,
          ),
        );
        setGroomLastName(
          enforcePersonNamePartInput(
            reservation.groomLastName || groomParts.lastName,
          ),
        );
        setGroomTc(reservation.groomTc ?? "");
        setGroomPhone(normalizeTurkishMobileForStorage(reservation.groomPhone));
        setTotalPrice(reservation.totalPrice);
        setTotalPriceManual(true);
        setDiscountAmount(reservation.discountAmount);
        setDiscountEnabled(
          reservation.discountEnabled ?? reservation.discountAmount > 0,
        );
        setNotes(reservation.notes ?? "");
        setPostShoot(parsePostShootSnapshot(reservation.postShoot));
        setItems(
          sortBySchedule<SelectedItem>(reservation.items.map(
            (item: {
              id: string;
              shootType: {
                id: string;
                label: string;
                package: {
                  id: string;
                  title: string;
                  accentColor?: string | null;
                  serviceArea: {
                    id: string;
                    title: string;
                    slug: string;
                    accentColor: string;
                    scheduleType: "indoor" | "outdoor";
                  };
                };
              };
              paymentType: PaymentType;
              unitPrice: number;
              shootDate: string;
              shootContent: string;
              readyTime: string;
              location: string;
              agreedUnitPrice: number;
              departureTime: string | null;
              arrivalTime: string | null;
              startTime: string | null;
              endTime: string | null;
            }) => {
              const serviceArea = item.shootType.package.serviceArea;
              const outdoor = isOutdoorScheduleType(serviceArea.scheduleType);
              return {
              itemKey: item.id,
              shootTypeId: item.shootType.id,
              packageId: item.shootType.package.id,
              packageTitle: item.shootType.package.title,
              serviceAreaId: serviceArea.id,
              serviceAreaSlug: serviceArea.slug,
              serviceAreaTitle: serviceArea.title,
              paymentType: item.paymentType,
              unitPrice: item.unitPrice,
              label: item.shootType.label,
              accentColor:
                item.shootType.package.accentColor || serviceArea.accentColor,
              shootDate: toDateInputValue(item.shootDate),
              shootContent: item.shootContent,
              readyTime: item.readyTime?.trim() || DEFAULT_READY_TIME,
              location: item.location,
              agreedUnitPrice: item.agreedUnitPrice,
              departureTime:
                item.departureTime ??
                (outdoor ? OUTDOOR_DEFAULT_DEPARTURE_TIME : ""),
              arrivalTime:
                item.arrivalTime ??
                (outdoor ? OUTDOOR_DEFAULT_ARRIVAL_TIME : ""),
              startTime: item.startTime ?? "",
              endTime: item.endTime ?? "",
            };
            },
          )),
        );
        setInstallments(
          reservation.installments?.length > 0
            ? reservation.installments.map(
                (row: {
                  amount: number;
                  dueDate: string;
                  paidAt?: string | null;
                }) => ({
                  amount: row.amount,
                  dueDate: toDateInputValue(row.dueDate),
                  paidAt: row.paidAt ?? null,
                }),
              )
            : [{ amount: 0, dueDate: "" }],
        );
        }
      } else if (requestId) {
        const requestRes = await fetch(`/api/admin/requests/${requestId}`);
        const request = await requestRes.json();
        const parsedContact = parseRequestCustomerName(request.customerName);
        const contactRole = request.contactRole ?? parsedContact.role;
        const contactFirstName =
          request.contactFirstName?.trim() || parsedContact.firstName;
        const contactLastName =
          request.contactLastName?.trim() || parsedContact.lastName;

        if (contactRole === "gelin") {
          setBrideFirstName(enforcePersonNamePartInput(contactFirstName));
          setBrideLastName(enforcePersonNamePartInput(contactLastName));
          if (request.customerPhone && request.customerPhone !== "—") {
            setBridePhone(normalizeTurkishMobileForStorage(request.customerPhone));
          }
        } else if (contactRole === "damat") {
          setGroomFirstName(enforcePersonNamePartInput(contactFirstName));
          setGroomLastName(enforcePersonNamePartInput(contactLastName));
          if (request.customerPhone && request.customerPhone !== "—") {
            setGroomPhone(normalizeTurkishMobileForStorage(request.customerPhone));
          }
        }
        const defaultDate = toDateInputValue(request.shootDate);
        const mapped: SelectedItem[] = request.items.map(
          (item: {
            shootType: {
              id: string;
              label: string;
              package: {
                id: string;
                title: string;
                accentColor?: string | null;
                serviceArea: {
                  id: string;
                  title: string;
                  slug: string;
                  accentColor: string;
                  scheduleType: "indoor" | "outdoor";
                };
              };
            };
            paymentType: PaymentType;
            unitPrice: number;
            shootDate?: string | null;
          }) => {
            const serviceArea = item.shootType.package.serviceArea;
            const outdoor = isOutdoorScheduleType(serviceArea.scheduleType);
            const shootType = item.shootType as typeof item.shootType & {
              cashPrice?: number;
              installmentPrice?: number;
            };
            // Talepte paket indirimi fiyata gömülü gelir; formda liste fiyatı
            // kullanılır, indirim ödeme planında ayrı satır olarak hesaplanır.
            const listPrice = usesInstallmentPricing(item.paymentType)
              ? (shootType.installmentPrice ?? item.unitPrice)
              : (shootType.cashPrice ?? item.unitPrice);
            const itemDate = item.shootDate
              ? toDateInputValue(item.shootDate)
              : defaultDate;
            // Ödeme tipi, şehir ve fiyat müşterinin talebinden; saatler
            // paketin kayıtlı ayarından gelir.
            const preset = presetMap[item.shootType.id]?.item;
            return {
              itemKey: nanoid(10),
              shootTypeId: item.shootType.id,
              packageId: item.shootType.package.id,
              packageTitle: item.shootType.package.title,
              serviceAreaId: serviceArea.id,
              serviceAreaSlug: serviceArea.slug,
              serviceAreaTitle: serviceArea.title,
              paymentType: item.paymentType,
              unitPrice: listPrice,
              label: item.shootType.label,
              accentColor:
                item.shootType.package.accentColor || serviceArea.accentColor,
              shootDate: itemDate,
              shootContent: item.shootType.label,
              readyTime: preset?.readyTime || DEFAULT_READY_TIME,
              location: request.city ?? "",
              agreedUnitPrice: listPrice,
              departureTime: outdoor
                ? (preset?.departureTime ?? OUTDOOR_DEFAULT_DEPARTURE_TIME)
                : "",
              arrivalTime: outdoor
                ? (preset?.arrivalTime ?? OUTDOOR_DEFAULT_ARRIVAL_TIME)
                : "",
              startTime: outdoor ? "" : (preset?.startTime ?? ""),
              endTime: outdoor ? "" : (preset?.endTime ?? ""),
            };
          },
        );
        setItems(sortBySchedule(mapped));
        setPostShoot((prev) =>
          seedStageTagsFromPresets(prev, mapped, presetMap),
        );
        const total = mapped.reduce((sum, i) => sum + i.agreedUnitPrice, 0);
        setTotalPrice(total);
        setInstallments(
          ensureInstallmentPlan(
            [],
            total,
            defaultInstallmentCount(mapped.map((i) => i.paymentType)),
          ),
        );
      } else if (
        prefillDateParam &&
        /^\d{4}-\d{2}-\d{2}$/.test(prefillDateParam)
      ) {
        setDefaultShootDate(prefillDateParam);
      }

      setLoading(false);
      window.setTimeout(() => {
        hydrateReadyRef.current = true;
      }, 0);
    }

    load();
  }, [requestId, reservationId, prefillDateParam]);

  function buildDraftPayload() {
    return {
      brideFirstName,
      brideLastName,
      brideTc,
      bridePhone,
      groomFirstName,
      groomLastName,
      groomTc,
      groomPhone,
      totalPrice,
      discountAmount: discountEnabled ? discountAmount : 0,
      discountEnabled,
      notes,
      items,
      installments,
      postShoot,
      ...(requestId && !isEditing ? { requestId } : {}),
    };
  }

  async function saveDraft(options?: { navigateToList?: boolean }) {
    const payload = buildDraftPayload();
    if (!hasMeaningfulDraftContent(payload)) {
      setError("Taslak kaydetmek için en az bir bilgi girin.");
      return false;
    }

    setSavingDraft(true);
    setError("");

    const response = await fetch("/api/admin/reservations/draft", {
      method: reservationId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        ...(reservationId ? { reservationId } : {}),
      }),
    });

    setSavingDraft(false);

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      setError(data.error ?? "Taslak kaydedilemedi");
      return false;
    }

    const data = await response.json();
    setDirty(false);
    setIsDraft(true);

    if (options?.navigateToList) {
      router.push("/admin/rezervasyonlar");
      router.refresh();
      return true;
    }

    if (!isEditing) {
      router.replace(`/admin/rezervasyonlar/${data.id}/duzenle`);
      router.refresh();
    }

    return true;
  }

  async function handleBackClick(
    event: React.MouseEvent<HTMLAnchorElement>,
  ) {
    if (!dirty) return;

    event.preventDefault();
    if (isEditing && !isDraft) {
      if (
        window.confirm(
          "Kaydedilmemiş değişiklikler var. Kaydetmeden çıkmak istiyor musunuz?",
        )
      ) {
        router.push(backHref);
      }
      return;
    }

    const shouldSave = window.confirm(
      "Girdiğiniz bilgiler kaybolacak. Taslak olarak kaydedip çıkmak ister misiniz?",
    );
    if (shouldSave) {
      const saved = await saveDraft({ navigateToList: true });
      if (!saved) return;
      return;
    }

    const discard = window.confirm(
      "Kaydetmeden çıkmak istediğinize emin misiniz? Bilgiler silinecek.",
    );
    if (discard) {
      router.push(backHref);
    }
  }

  useEffect(() => {
    if (loading || serviceAreas.length === 0 || items.length === 0) return;

    setPostShoot((prev) => {
      const allKeysPresent = items.every(
        (item) => prev.itemStageTags?.[item.itemKey],
      );
      if (allKeysPresent) return prev;

      return syncPostShootWithItems(
        prev,
        items.map((item) => ({
          shootTypeId: item.shootTypeId,
          serviceAreaTitle: item.serviceAreaTitle,
          itemKey: item.itemKey,
        })),
        serviceAreas,
      );
    });
  }, [loading, serviceAreas, itemKeysSignature, items]);

  useEffect(() => {
    if (loading) return;

    if (items.length === 0) {
      trackedItemsTotalRef.current = null;
      if (!totalPriceManual) {
        setTotalPrice(0);
      }
      return;
    }

    const previousTotal = trackedItemsTotalRef.current;
    trackedItemsTotalRef.current = itemsTotal;

    // Paket eklenince/çıkarılınca veya fiyatı değişince toplam her zaman
    // güncellenir (elle girilmiş toplam da). İlk yüklemede kayıtlı toplam korunur.
    if (previousTotal === null) {
      if (!totalPriceManual) setTotalPrice(itemsTotal);
      return;
    }

    if (itemsTotal !== previousTotal) {
      setTotalPrice(itemsTotal);
    }
  }, [loading, itemsTotal, items.length, totalPriceManual]);

  useEffect(() => {
    if (loading) return;

    setInstallments((prev) => {
      const prevTotal = prev.reduce((sum, row) => sum + row.amount, 0);
      if (prevTotal === expectedPayable && prev.every((row) => row.dueDate)) {
        return prev;
      }
      return ensureInstallmentPlan(prev, expectedPayable, 1);
    });
  }, [loading, expectedPayable]);

  // Ödeme tipi değişince varsayılan vade sayısına tamamla
  // (taksitli → 3, vadeli → 2). Fazladan eklenen vadeler korunur.
  const paymentTypesRef = useRef<string | null>(null);
  useEffect(() => {
    if (loading) return;
    const previous = paymentTypesRef.current;
    paymentTypesRef.current = paymentTypesSignature;
    if (previous === null || previous === paymentTypesSignature) return;
    const minCount = defaultInstallmentCount(
      items.map((item) => item.paymentType),
    );
    const previousDefault = defaultInstallmentCount(
      previous.split(",") as PaymentType[],
    );
    setInstallments((prev) => {
      if (prev.length < minCount) {
        return ensureInstallmentPlan(prev, expectedPayable, minCount);
      }
      // Vade sayısı otomatik oluşan haldeyse yeni tipin varsayılanına indir.
      const untouched =
        prev.length === previousDefault && !prev.some((row) => row.paidAt);
      return untouched && prev.length > minCount
        ? ensureInstallmentPlan(prev.slice(0, minCount), expectedPayable, minCount)
        : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, paymentTypesSignature]);

  // Paket indirimi otomatik: paketler veya fiyatlar değişince yeniden hesaplanır.
  // Mevcut rezervasyon açılırken kayıtlı indirim korunur.
  const bundleSignatureRef = useRef<string | null>(null);
  useEffect(() => {
    if (loading || serviceAreas.length === 0) return;
    const signature = items
      .map((item) => `${item.shootTypeId}:${item.agreedUnitPrice}:${item.paymentType}`)
      .join("|");
    const previous = bundleSignatureRef.current;
    bundleSignatureRef.current = signature;
    if (previous === signature) return;
    if (previous === null && reservationId) return;
    setDiscountAmount(bundleDiscount);
    setDiscountEnabled(bundleDiscount > 0);
  }, [loading, serviceAreas.length, items, bundleDiscount, reservationId]);

  useEffect(() => {
    const dates = [...new Set(items.map((item) => item.shootDate).filter(Boolean))];
    if (dates.length === 0) {
      setExistingDateConflicts([]);
      setAllowDateConflicts(false);
      return;
    }

    let cancelled = false;

    Promise.all(
      dates.map((shootDate) =>
        fetch("/api/admin/calendar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shootDate,
            excludeReservationId: reservationId,
          }),
        }).then((res) => res.json()),
      ),
    ).then((results) => {
      if (cancelled) return;
      const conflicts = results.flatMap((result) =>
        Array.isArray(result?.conflicts)
          ? (result.conflicts as ShootDateConflict[])
          : [],
      );
      setExistingDateConflicts(conflicts);
      setAllowDateConflicts(false);
    });

    return () => {
      cancelled = true;
    };
  }, [items, reservationId]);

  function addItem(shootTypeId: string) {
    const context = findShootTypeContext(serviceAreas, shootTypeId);
    if (!context) return;

    const { serviceArea, package: pkg, shootType } = context;
    const outdoor = isOutdoorScheduleType(serviceArea.scheduleType);
    const preset = presets[shootType.id]?.item;
    const paymentType = preset?.paymentType ?? "pesin";
    // Fiyat kayıtlı ayardan değil, her zaman paketin güncel fiyatından gelir.
    const listPrice = usesInstallmentPricing(paymentType)
      ? shootType.installmentPrice
      : shootType.cashPrice;

    const newItem: SelectedItem = {
      itemKey: nanoid(10),
      shootTypeId: shootType.id,
      packageId: pkg.id,
      packageTitle: pkg.title,
      serviceAreaId: serviceArea.id,
      serviceAreaSlug: serviceArea.slug,
      serviceAreaTitle: serviceArea.title,
      paymentType,
      unitPrice: listPrice,
      label: shootType.label,
      accentColor: pkg.accentColor || serviceArea.accentColor,
      shootDate: defaultShootDate || items[items.length - 1]?.shootDate || "",
      shootContent: shootType.label,
      readyTime: preset?.readyTime || DEFAULT_READY_TIME,
      location: preset?.location ?? "",
      agreedUnitPrice: listPrice,
      departureTime: outdoor
        ? (preset?.departureTime ?? OUTDOOR_DEFAULT_DEPARTURE_TIME)
        : "",
      arrivalTime: outdoor
        ? (preset?.arrivalTime ?? OUTDOOR_DEFAULT_ARRIVAL_TIME)
        : "",
      startTime: outdoor ? "" : (preset?.startTime ?? ""),
      endTime: outdoor ? "" : (preset?.endTime ?? ""),
    };

    const nextItems = sortBySchedule([...items, newItem]);
    setItems(nextItems);
    setPostShoot((prev) => seedStageTagsFromPresets(prev, [newItem], presets));
    applyPostShootSync(nextItems);
  }

  function removeItem(index: number) {
    markDirty();
    const nextItems = items.filter((_, i) => i !== index);
    setItems(nextItems);
    applyPostShootSync(nextItems);
  }

  function updateItem(index: number, patch: Partial<SelectedItem>) {
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  }

  /** Tarih/saat alanından çıkınca paketleri saat sırasına diz. */
  function resortItems() {
    setItems((prev) => {
      const sorted = sortBySchedule(prev);
      return sorted.every((item, index) => item === prev[index]) ? prev : sorted;
    });
  }

  /** Kutunun o anki içeriğini yalnızca bu paket (çekim türü) için kaydeder. */
  async function savePreset(
    item: SelectedItem,
    section: ReservationPresetSection,
  ) {
    const data =
      section === "item"
        ? pickItemPreset(item)
        : (postShoot.itemStageTags?.[item.itemKey] ??
          emptyItemWorkflowStageTags());
    const response = await fetch("/api/admin/reservation-presets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shootTypeId: item.shootTypeId, section, data }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "Kaydedilemedi");
    setPresets((prev) => ({
      ...prev,
      [item.shootTypeId]: { ...prev[item.shootTypeId], [section]: result.data },
    }));
  }

  async function resetPreset(
    item: SelectedItem,
    section: ReservationPresetSection,
  ) {
    const response = await fetch("/api/admin/reservation-presets", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shootTypeId: item.shootTypeId, section }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error ?? "Kayıt silinemedi");
    }
    setPresets((prev) => ({
      ...prev,
      [item.shootTypeId]: { ...prev[item.shootTypeId], [section]: undefined },
    }));
  }

  function updateItemStageTags(itemKey: string, stageTags: ItemWorkflowStageTags) {
    markDirty();
    setPostShoot((prev) => ({
      ...prev,
      itemStageTags: {
        ...(prev.itemStageTags ?? {}),
        [itemKey]: stageTags,
      },
      source: "manual",
    }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    let confirmedAllowDateConflicts = allowDateConflicts;
    if (timeOverlaps.length > 0) {
      setError(
        "Aynı güne ikinci randevu yalnızca farklı saatlerde oluşturulabilir. Saat aralığını mevcut randevuyla çakışmayacak şekilde girin.",
      );
      return;
    }

    if (sameDayOnly.length > 0 && !confirmedAllowDateConflicts) {
      const summary = formatShootDateConflictSummary(sameDayOnly);
      const confirmed = window.confirm(
        `Bu tarihte zaten rezervasyon var. Aynı güne (farklı saatlerde) ikinci randevu eklemek istiyor musunuz?\n\n${summary}\n\nOnaylarsanız mevcut randevu silinmez; ikinci randevu da aynı güne kaydedilir.`,
      );
      if (!confirmed) return;
      confirmedAllowDateConflicts = true;
      setAllowDateConflicts(true);
    }

    if (!isValidTurkishMobilePhone(groomPhone)) {
      setError("Damat telefonu 10 haneli olmalı ve 5 ile başlamalıdır.");
      return;
    }

    if (!isValidTurkishMobilePhone(bridePhone)) {
      setError("Gelin telefonu 10 haneli olmalı ve 5 ile başlamalıdır.");
      return;
    }

    if (installmentTotal !== expectedPayable) {
      const confirmed = window.confirm(
        `Ödeme vadeleri toplamı (${formatPrice(installmentTotal)}) beklenen tutarla (${formatPrice(expectedPayable)}) eşleşmiyor. Yine de kaydetmek istiyor musunuz?`,
      );
      if (!confirmed) return;
    }

    if (installments.some((row) => !row.dueDate)) {
      setError("Tüm ödeme vadeleri için vade tarihi seçin.");
      return;
    }

    if (installments.some((row) => row.amount <= 0)) {
      setError("Ödeme vadelerinde geçerli tutarlar girin.");
      return;
    }

    setSaving(true);
    setError("");

    const normalizedPostShoot = normalizePostShootSnapshotForSubmit(postShoot);
    const normalizedInstallments = installments.map((row) => ({
      amount: Math.round(row.amount),
      dueDate: row.dueDate,
      paidAt: row.paidAt ?? null,
    }));

    const payload = {
      brideFirstName,
      brideLastName,
      brideTc: brideTc || undefined,
      bridePhone,
      groomFirstName,
      groomLastName,
      groomTc: groomTc || undefined,
      groomPhone,
      totalPrice,
      cancellationFeeMax,
      discountAmount: discountEnabled ? discountAmount : 0,
      discountEnabled,
      postShoot: normalizedPostShoot,
      notes: notes || undefined,
      items: items.map((item) => {
        const context = findShootTypeContext(serviceAreas, item.shootTypeId);
        const outdoor = isOutdoorScheduleType(
          context?.serviceArea.scheduleType,
        );
        const workflowStageTags =
          normalizedPostShoot.itemStageTags?.[item.itemKey];
        return {
          shootTypeId: item.shootTypeId,
          itemKey: item.itemKey,
          ...(workflowStageTags ? { workflowStageTags } : {}),
          paymentType: item.paymentType,
          unitPrice: item.unitPrice,
          shootDate: item.shootDate,
          shootContent: item.label,
          readyTime: item.readyTime?.trim() || DEFAULT_READY_TIME,
          location: item.location,
          agreedUnitPrice: item.agreedUnitPrice,
          departureTime: outdoor ? item.departureTime || null : null,
          arrivalTime: outdoor ? item.arrivalTime || null : null,
          startTime: outdoor ? null : item.startTime || null,
          endTime: outdoor ? null : item.endTime || null,
        };
      }),
      installments: normalizedInstallments,
      ...(confirmedAllowDateConflicts ? { allowDateConflicts: true } : {}),
      ...(requestId && !isEditing ? { requestId } : {}),
    };

    const response = await fetch(
      isEditing
        ? `/api/admin/reservations/${reservationId}`
        : "/api/admin/reservations",
      {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );

    setSaving(false);

    if (!response.ok) {
      const data = await response.json();
      setError(
        data.error ??
          (isEditing
            ? "Rezervasyon güncellenemedi"
            : "Rezervasyon oluşturulamadı"),
      );
      if (data.conflicts) {
        setExistingDateConflicts(data.conflicts);
        setAllowDateConflicts(false);
      }
      return;
    }

    const data = await response.json();
    router.push(
      isEditing
        ? `/admin/rezervasyonlar/${reservationId}`
        : `/admin/rezervasyonlar/${data.id}`,
    );
    router.refresh();
  }

  if (loading) return <p className="text-zinc-400">Yükleniyor...</p>;

  const backHref =
    isEditing && !isDraft
      ? `/admin/rezervasyonlar/${reservationId}`
      : "/admin/rezervasyonlar";

  const coupleTitle = formatCoupleName(
    joinPersonName(brideFirstName, brideLastName),
    joinPersonName(groomFirstName, groomLastName),
  );

  const canSaveDraft = !isEditing || isDraft;

  return (
    <form
      onSubmit={handleSubmit}
      onInput={markDirty}
      onChange={markDirty}
      className="mx-auto min-w-0 max-w-4xl space-y-6"
    >
      <div>
        <Link
          href={backHref}
          onClick={handleBackClick}
          className="text-sm text-zinc-400 hover:text-white"
        >
          ← {isEditing && !isDraft ? "Müşteri Önizlemesi" : "Rezervasyonlar"}
        </Link>
        <p className="mt-2 text-xs uppercase tracking-widest text-zinc-500">
          Sipariş Formu
          {isDraft ? ` · ${RESERVATION_STATUS_LABELS.taslak}` : ""}
        </p>
        <h1 className="mt-1 text-xl font-semibold text-white sm:text-2xl">
          {isEditing ? `${coupleTitle} — Düzenle` : "Yeni Rezervasyon"}
        </h1>
        {defaultShootDate && !isEditing ? (
          <p className="mt-3 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm text-zinc-300">
            Seçilen çekim tarihi:{" "}
            <span className="font-semibold text-white">
              {format(new Date(`${defaultShootDate}T12:00:00`), "d MMMM yyyy", {
                locale: tr,
              })}
            </span>
          </p>
        ) : null}
      </div>

      {timeOverlaps.length > 0 ? (
        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1 space-y-3 break-words">
            <p className="font-medium">
              Aynı saatlere denk gelen ikinci randevu oluşturulamaz. Saat
              aralığını mevcut randevuyla çakışmayacak şekilde girin.
            </p>
            <ul className="space-y-3">
              {timeOverlaps.map((conflict) => (
                <li
                  key={`hard-${conflict.date}`}
                  className="rounded-lg bg-black/20 px-3 py-2"
                >
                  <p className="font-semibold text-red-50">
                    {format(
                      new Date(`${conflict.date}T12:00:00`),
                      "d MMMM yyyy",
                      { locale: tr },
                    )}
                  </p>
                  <ul className="mt-2 space-y-2">
                    {conflict.reservations.map((reservation) => (
                      <li key={reservation.reservationId}>
                        <p className="text-red-50">{reservation.coupleName}</p>
                        <ul className="mt-1 space-y-1 text-red-100/85">
                          {reservation.items.map((item, index) => {
                            const title = [
                              item.serviceAreaTitle,
                              item.packageTitle,
                              item.shootTypeLabel,
                            ]
                              .filter(Boolean)
                              .join(" · ");
                            const time = item.isOutdoor
                              ? [item.departureTime, item.arrivalTime]
                                  .filter(Boolean)
                                  .join("–")
                              : [item.startTime, item.endTime]
                                  .filter(Boolean)
                                  .join("–");
                            return (
                              <li
                                key={`${reservation.reservationId}-${index}`}
                              >
                                • {title}
                                {time ? ` (${time})` : ""}
                              </li>
                            );
                          })}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {sameDayOnly.length > 0 && timeOverlaps.length === 0 ? (
        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1 space-y-3 break-words">
            <div>
              <p className="font-medium">
                Bu tarihte zaten rezervasyon var. Saatler çakışmıyorsa aynı güne
                ikinci randevu ekleyebilirsiniz; mevcut randevu silinmez.
              </p>
              <ul className="mt-3 space-y-3">
                {sameDayOnly.map((conflict) => (
                  <li
                    key={`soft-${conflict.date}`}
                    className="rounded-lg bg-black/20 px-3 py-2"
                  >
                    <p className="font-semibold text-amber-50">
                      {format(
                        new Date(`${conflict.date}T12:00:00`),
                        "d MMMM yyyy",
                        { locale: tr },
                      )}
                    </p>
                    <ul className="mt-2 space-y-2">
                      {conflict.reservations.map((reservation) => (
                        <li key={reservation.reservationId}>
                          <p className="text-amber-50">
                            {reservation.coupleName}
                          </p>
                          <ul className="mt-1 space-y-1 text-amber-100/85">
                            {reservation.items.map((item, index) => {
                              const title = [
                                item.serviceAreaTitle,
                                item.packageTitle,
                                item.shootTypeLabel,
                              ]
                                .filter(Boolean)
                                .join(" · ");
                              const time = item.isOutdoor
                                ? [item.departureTime, item.arrivalTime]
                                    .filter(Boolean)
                                    .join("–")
                                : [item.startTime, item.endTime]
                                    .filter(Boolean)
                                    .join("–");
                              return (
                                <li
                                  key={`${reservation.reservationId}-${index}`}
                                >
                                  • {title}
                                  {time ? ` (${time})` : ""}
                                </li>
                              );
                            })}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
            <label className="flex cursor-pointer items-start gap-2 text-amber-50">
              <input
                type="checkbox"
                checked={allowDateConflicts}
                onChange={(event) =>
                  setAllowDateConflicts(event.target.checked)
                }
                className="mt-1 h-4 w-4 rounded border-amber-400/50 bg-black/30"
              />
              <span>
                Aynı güne (farklı saatlerde) ikinci randevuyu eklemek istediğimi
                onaylıyorum.
              </span>
            </label>
          </div>
        </div>
      ) : null}

      {reservationId && trackingMeta ? (
        <ReservationTrackingAdmin
          reservationId={reservationId}
          meta={trackingMeta}
          visibleItemIds={items.map((item) => item.itemKey)}
          onWorkflowChange={(updated) =>
            setPostShoot((prev) => ({
              ...prev,
              itemWorkflows: updated.itemWorkflows,
            }))
          }
        />
      ) : null}

      <Section title="1. Müşteri Bilgileri">
        <div className="space-y-4">
          <div className="grid-safe grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Field label="Damat Ad">
              <PersonNameInput
                value={groomFirstName}
                onChange={setGroomFirstName}
                required
                autoComplete="given-name"
                className={inputClass}
              />
            </Field>
            <Field label="Damat Soyad">
              <PersonNameInput
                value={groomLastName}
                onChange={setGroomLastName}
                required
                autoComplete="family-name"
                className={inputClass}
              />
            </Field>
            <Field label="Damat TC">
              <input
                value={groomTc}
                onChange={(e) => setGroomTc(e.target.value.replace(/\D/g, "").slice(0, 11))}
                pattern="\d{11}"
                placeholder="11 haneli"
                className={inputClass}
              />
            </Field>
            <Field label="Damat Tel">
              <PhoneInput
                value={groomPhone}
                onChange={setGroomPhone}
                required
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid-safe grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Field label="Gelin Ad">
              <PersonNameInput
                value={brideFirstName}
                onChange={setBrideFirstName}
                required
                autoComplete="given-name"
                className={inputClass}
              />
            </Field>
            <Field label="Gelin Soyad">
              <PersonNameInput
                value={brideLastName}
                onChange={setBrideLastName}
                required
                autoComplete="family-name"
                className={inputClass}
              />
            </Field>
            <Field label="Gelin TC">
              <input
                value={brideTc}
                onChange={(e) => setBrideTc(e.target.value.replace(/\D/g, "").slice(0, 11))}
                pattern="\d{11}"
                placeholder="11 haneli"
                className={inputClass}
              />
            </Field>
            <Field label="Gelin Tel">
              <PhoneInput
                value={bridePhone}
                onChange={setBridePhone}
                required
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Notlar (müşteri önizlemesinde görünür)">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className={`${inputClass} resize-y`}
            />
          </Field>
        </div>
      </Section>

      <Section title="2. Çekim Hizmeti">
        <div className="mb-4">
          <select
            onChange={(e) => {
              if (e.target.value) {
                addItem(e.target.value);
                e.target.value = "";
              }
            }}
            className="w-full rounded-lg border border-white/10 bg-[#141414] px-3 py-2 text-sm text-white sm:max-w-xs sm:ml-auto sm:block"
            defaultValue=""
          >
            <option value="">Paket ekle...</option>
            {serviceAreas.filter(isActiveRecord).flatMap((serviceArea) =>
              serviceArea.packages.filter(isActiveRecord).flatMap((pkg) =>
                pkg.shootTypes.filter(isActiveRecord).map((shootType) => (
                  <option key={shootType.id} value={shootType.id}>
                    {serviceArea.title} › {pkg.title} — {shootType.label}
                  </option>
                )),
              ),
            )}
          </select>
        </div>

        <div className="space-y-4">
          {items.map((item, index) => {
            const context = findShootTypeContext(serviceAreas, item.shootTypeId);
            const outdoor = isOutdoorScheduleType(
              context?.serviceArea.scheduleType,
            );

            return (
              <div
                key={item.itemKey}
                onBlur={resortItems}
                className="rounded-xl border border-white/10 p-4"
                style={{ borderColor: `${item.accentColor}55` }}
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3
                      className="text-lg font-semibold"
                      style={{ color: item.accentColor }}
                    >
                      {item.serviceAreaTitle}
                    </h3>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {item.packageTitle} · {item.label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(index)}
                    className="text-sm text-red-400"
                  >
                    Kaldır
                  </button>
                </div>

                <div className="grid-safe grid gap-3 md:grid-cols-2">
                  <Field label="Çekim Günü">
                    <input
                      type="date"
                      value={item.shootDate}
                      onChange={(e) =>
                        updateItem(index, { shootDate: e.target.value })
                      }
                      required
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Hazır Olma Saati">
                    <input
                      type="time"
                      step={TIME_STEP_SECONDS}
                      value={item.readyTime}
                      onChange={(e) =>
                        updateItem(index, {
                          readyTime: snapTimeToQuarterHour(e.target.value),
                        })
                      }
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Belirlenen Fiyat (₺)">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={formatMoneyInputValue(item.agreedUnitPrice)}
                      onChange={(e) => {
                        const agreedUnitPrice = parseMoneyInput(e.target.value);
                        updateItem(index, {
                          agreedUnitPrice,
                          unitPrice: agreedUnitPrice,
                        });
                      }}
                      required
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Çekim Lokasyonu">
                    <input
                      value={item.location}
                      onChange={(e) =>
                        updateItem(index, { location: e.target.value })
                      }
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Ödeme Tipi">
                    <select
                      value={item.paymentType}
                      onChange={(e) => {
                        const paymentType = e.target.value as PaymentType;
                        const shootType = context?.shootType;
                        if (!shootType) return;
                        const unitPrice = usesInstallmentPricing(paymentType)
                          ? shootType.installmentPrice
                          : shootType.cashPrice;
                        updateItem(index, {
                          paymentType,
                          unitPrice,
                          agreedUnitPrice: unitPrice,
                        });
                      }}
                      className={inputClass}
                    >
                      <option value="pesin">{paymentLabels.pesin}</option>
                      <option value="taksitli">{paymentLabels.taksitli}</option>
                      <option value="vadeli">{paymentLabels.vadeli}</option>
                    </select>
                  </Field>

                  {outdoor ? (
                    <>
                      <Field label="Rize'den Çıkış">
                        <input
                          type="time"
                          step={TIME_STEP_SECONDS}
                          value={item.departureTime}
                          onChange={(e) =>
                            updateItem(index, {
                              departureTime: snapTimeToQuarterHour(e.target.value),
                            })
                          }
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Rize'ye Varış">
                        <input
                          type="time"
                          step={TIME_STEP_SECONDS}
                          value={item.arrivalTime}
                          onChange={(e) =>
                            updateItem(index, {
                              arrivalTime: snapTimeToQuarterHour(e.target.value),
                            })
                          }
                          className={inputClass}
                        />
                      </Field>
                    </>
                  ) : (
                    <>
                      <Field label="Başlangıç">
                        <input
                          type="time"
                          step={TIME_STEP_SECONDS}
                          value={item.startTime}
                          onChange={(e) =>
                            updateItem(index, {
                              startTime: snapTimeToQuarterHour(e.target.value),
                            })
                          }
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Bitiş">
                        <input
                          type="time"
                          step={TIME_STEP_SECONDS}
                          value={item.endTime}
                          onChange={(e) =>
                            updateItem(index, {
                              endTime: snapTimeToQuarterHour(e.target.value),
                            })
                          }
                          className={inputClass}
                        />
                      </Field>
                    </>
                  )}
                </div>
                <ReservationPresetControls
                  packageLabel={`${item.serviceAreaTitle} · ${item.packageTitle} · ${item.label}`}
                  hint="Saatler, lokasyon ve ödeme tipi kaydedilir; çekim günü ve fiyat kaydedilmez."
                  hasPreset={Boolean(presets[item.shootTypeId]?.item)}
                  onSave={() => savePreset(item, "item")}
                  onReset={() => resetPreset(item, "item")}
                />
              </div>
            );
          })}
        </div>

        {items.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz paket eklenmedi.</p>
        ) : (
          <p className="mt-4 text-right text-sm text-zinc-400">
            Paket toplamı: {formatPrice(itemsTotal)}
          </p>
        )}
      </Section>

      <Section title="3. Süreç Etiketleri">
        <p className="text-sm text-zinc-400">
          Sipariş takibindeki her paket ve süreç adımı için gösterilecek etiketler.
          Paket incele bölümlerinden otomatik doldurulur; bu rezervasyon için
          paket bazında özelleştirebilirsiniz.
          {postShoot.source === "manual" ? (
            <span className="mt-1 block text-amber-300/90">
              Etiketler bu rezervasyon için özelleştirildi.
            </span>
          ) : null}
        </p>
        {items.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-500">
            Etiketleri düzenlemek için önce paket ekleyin.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {items.map((item) => (
              <ReservationPackageStageTagsEditor
                key={item.itemKey}
                serviceAreaTitle={item.serviceAreaTitle}
                packageTitle={item.packageTitle}
                shootTypeLabel={item.label}
                shootTypeId={item.shootTypeId}
                serviceAreas={serviceAreas}
                accentColor={item.accentColor}
                stageTags={
                  postShoot.itemStageTags?.[item.itemKey] ??
                  emptyItemWorkflowStageTags()
                }
                onChange={(tags) => updateItemStageTags(item.itemKey, tags)}
                footer={
                  <ReservationPresetControls
                    packageLabel={`${item.serviceAreaTitle} · ${item.packageTitle} · ${item.label}`}
                    hint="Bu paketin tüm etiketleri ve süreç bölümleri birlikte kaydedilir."
                    hasPreset={Boolean(presets[item.shootTypeId]?.tags)}
                    onSave={() => savePreset(item, "tags")}
                    onReset={() => resetPreset(item, "tags")}
                  />
                }
              />
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => applyPostShootSync(items, true)}
          disabled={items.length === 0}
          className="mt-4 text-sm text-zinc-400 hover:text-white disabled:opacity-40"
        >
          Paket incele etiketlerinden yeniden doldur
        </button>
      </Section>

      <Section title="4. Ödeme Planı">
        <div className="grid-safe grid gap-4 md:grid-cols-2">
          <Field label="Toplam Fiyat (₺)">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={formatMoneyInputValue(totalPrice)}
              onChange={(e) => {
                setTotalPriceManual(true);
                setTotalPrice(parseMoneyInput(e.target.value));
              }}
              required
              className={inputClass}
            />
          </Field>
          {discountEnabled ? (
            <Field label="İndirim (₺)">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={formatMoneyInputValue(discountAmount)}
                onChange={(e) => setDiscountAmount(parseMoneyInput(e.target.value))}
                className={inputClass}
              />
              <p className="mt-1.5 text-xs text-emerald-400/90">
                {bundleDiscount > 0 && discountAmount === bundleDiscount
                  ? "Otomatik: ek paketlere %10 indirim (fiyatı düşük olan pakete)"
                  : bundleDiscount > 0
                    ? `Otomatik paket indirimi ${formatPrice(bundleDiscount)}; tutar elle değiştirildi.`
                    : "Elle girilen indirim"}
              </p>
            </Field>
          ) : null}
          <Field label="Cayma Bedeli Maksimum (₺)">
            <input
              type="text"
              readOnly
              value={formatPrice(cancellationFeeMax)}
              className={`${inputClass} cursor-default bg-white/5 text-zinc-300`}
              aria-describedby="cancellation-fee-hint"
            />
            <p id="cancellation-fee-hint" className="mt-1.5 text-xs text-zinc-500">
              Otomatik hesaplanır: {describeCancellationFeeRate(cancellationFeeRate)}
            </p>
          </Field>
          <Field label="Mücbir Sebep Cayma Bedeli (₺)">
            <input
              type="text"
              readOnly
              value={formatPrice(forceMajeureFee)}
              className={`${inputClass} cursor-default bg-white/5 text-zinc-300`}
            />
            <p className="mt-1.5 text-xs text-zinc-500">
              %25 — Mücbir sebeplerle yapılan iptallerde uygulanır.
            </p>
          </Field>
        </div>

        <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={discountEnabled}
            onChange={(event) => {
              setDiscountEnabled(event.target.checked);
              setDiscountAmount(event.target.checked ? bundleDiscount : 0);
            }}
          />
          İndirim uygula
        </label>

        <dl className="mt-4 space-y-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">
          <SummaryRow label="Paket toplamı" value={formatPrice(totalPrice)} />
          {effectiveDiscount > 0 ? (
            <SummaryRow
              label={
                bundleDiscount > 0 && discountAmount === bundleDiscount
                  ? "Paket indirimi (%10)"
                  : "İndirim"
              }
              value={`−${formatPrice(effectiveDiscount)}`}
              className="text-emerald-400"
            />
          ) : null}
          <SummaryRow
            label="Ödenecek toplam"
            value={formatPrice(expectedPayable)}
            className="font-semibold text-white"
          />
          <SummaryRow
            label="Ödenen"
            value={formatPrice(paidInstallmentTotal)}
            className="text-emerald-400"
          />
          <SummaryRow
            label="Kalan bakiye"
            value={formatPrice(remainingBalance)}
            className={`border-t border-white/10 pt-1.5 font-semibold ${
              remainingBalance > 0 ? "text-red-400" : "text-emerald-400"
            }`}
          />
        </dl>

        <div className="mt-4 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-medium text-white">Ödeme Vadeleri</h3>
              <p className="mt-0.5 text-xs text-zinc-500">
                Bir vadenin tutarını değiştirdiğinizde kalan bakiye ödenmemiş
                diğer vadelere eşit bölünür. Ödenen vadeler sabit kalır.
              </p>
            </div>
            <button
              type="button"
              onClick={addInstallment}
              className="inline-flex shrink-0 items-center gap-1 text-sm text-zinc-400 hover:text-white"
            >
              <Plus className="h-4 w-4" />
              Vade Ekle
            </button>
          </div>
          {installments.map((row, index) => {
            const paid = Boolean(row.paidAt);
            return (
              <div
                key={index}
                className={`grid-safe grid items-end gap-3 rounded-xl border p-3 sm:grid-cols-[auto_1fr_1fr_auto] ${
                  paid
                    ? "border-emerald-500/40 bg-emerald-500/10"
                    : "border-red-500/30 bg-red-500/5"
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleInstallmentPaid(index)}
                  aria-label={paid ? "Ödeme alındı işaretini kaldır" : "Ödeme alındı işaretle"}
                  title={paid ? "Ödendi" : "Ödenmedi"}
                  className={`flex h-10 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition ${
                    paid
                      ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                      : "border-red-500/40 bg-red-500/10 text-red-300 hover:border-red-400"
                  }`}
                >
                  {paid ? <Check className="h-4 w-4" strokeWidth={2.5} /> : null}
                  {paid ? "Ödendi" : "Ödenmedi"}
                </button>
                <Field label={`Ödenecek Tutar ${index + 1} (₺)`}>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={formatMoneyInputValue(row.amount)}
                    onChange={(e) =>
                      updateInstallment(index, {
                        amount: parseMoneyInput(e.target.value),
                      })
                    }
                    required
                    className={`${inputClass} ${paid ? "text-emerald-300" : "text-red-300"}`}
                  />
                </Field>
                <Field label="Vade Tarihi">
                  <input
                    type="date"
                    value={row.dueDate}
                    onChange={(e) =>
                      updateInstallment(index, { dueDate: e.target.value })
                    }
                    required
                    className={inputClass}
                  />
                </Field>
                {installments.length > minInstallmentCount && !paid ? (
                  <button
                    type="button"
                    onClick={() => removeInstallment(index)}
                    className="self-end rounded-lg p-2 text-zinc-400 hover:text-red-400"
                    aria-label="Vadeyi kaldır"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <div />
                )}
              </div>
            );
          })}
          <p
            className={`text-sm ${
              installmentMismatch ? "text-amber-400" : "text-zinc-400"
            }`}
          >
            Beklenen ödeme: {formatPrice(expectedPayable)} — Vade toplamı:{" "}
            {formatPrice(installmentTotal)}
          </p>
          {installmentMismatch ? (
            <p className="text-sm text-amber-400">
              Vade tutarları toplamı genel tutarla eşleşmiyor. Kaydetmeden önce
              vadeleri güncelleyin veya kayıt sırasında onaylayın.
            </p>
          ) : null}
        </div>

        <div className="mt-4 flex min-w-0 gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-amber-100/90">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
          <p className="min-w-0 flex-1 break-words">{CANCELLATION_POLICY}</p>
        </div>
      </Section>

      {error ? <p className="text-sm text-red-400">{error}</p> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {canSaveDraft ? (
          <button
            type="button"
            disabled={saving || savingDraft}
            onClick={() => void saveDraft()}
            className="w-full rounded-xl border border-amber-400/40 bg-amber-500/10 px-6 py-3 text-sm font-semibold text-amber-100 transition hover:bg-amber-500/20 disabled:opacity-50 sm:w-auto"
          >
            {savingDraft ? "Taslak kaydediliyor..." : "Taslak Olarak Kaydet"}
          </button>
        ) : null}
        <button
          type="submit"
          disabled={
            saving ||
            savingDraft ||
            items.length === 0 ||
            timeOverlaps.length > 0 ||
            (sameDayOnly.length > 0 && !allowDateConflicts)
          }
          className="w-full rounded-xl bg-white px-6 py-3 text-sm font-semibold text-black disabled:opacity-50 sm:w-auto"
        >
          {saving
            ? isDraft
              ? "Rezervasyon oluşturuluyor..."
              : isEditing
                ? "Kaydediliyor..."
                : "Oluşturuluyor..."
            : isDraft
              ? "Rezervasyonu Tamamla"
              : isEditing
                ? "Değişiklikleri Kaydet"
                : "Rezervasyon Oluştur"}
        </button>
      </div>
      {canSaveDraft ? (
        <p className="text-xs text-zinc-500">
          Yarım kalan formu taslak olarak kaydedebilirsiniz. Taslaklar rezervasyon
          listesinde görünür; daha sonra düzenleyip tamamlayabilirsiniz.
        </p>
      ) : null}
    </form>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0f0f0f] p-5">
      <h2 className="font-semibold text-white">{title}</h2>
      {children}
    </div>
  );
}

function SummaryRow({
  label,
  value,
  className = "text-zinc-300",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 ${className}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="text-sm text-zinc-400">{label}</span>
      {children}
    </label>
  );
}

const inputClass =
  "box-border w-full min-w-0 max-w-full rounded-xl border border-white/10 bg-[#141414] px-4 py-2.5 text-white outline-none focus:border-white/30";
