"use client";

import { forwardRef, type Ref } from "react";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import { Camera, Check, NotebookPen, Phone, ShieldCheck } from "lucide-react";
import {
  RESERVATION_STATUS_LABELS,
  RESERVATION_STATUS_ORDER,
  formatPrice,
} from "@/lib/constants";
import {
  CANCELLATION_FEE_RATE_BEYOND_30,
  CANCELLATION_FEE_RATE_FORCE_MAJEURE,
  CANCELLATION_FEE_RATE_WITHIN_30,
  FORCE_MAJEURE_CANCELLATION_NOTE,
  calculateCancellationFeeAtRate,
} from "@/lib/cancellation-fee";
import type { TrackingData } from "@/lib/tracking-types";
import { normalizeTrackingData } from "@/lib/normalize-tracking-data";
import { resolveFullDayStoryCoverageLabel } from "@/lib/full-day-story-coverage";
import {
  firstNameFromFullName,
  formatPersonDisplayName,
} from "@/lib/reservation-utils";
import { formatPhoneDisplay } from "@/lib/phone-utils";
import { TrackingWorkflowTimeline } from "@/components/tracking/tracking-workflow-timeline";
import { TrackingPurchasedProducts } from "@/components/tracking/tracking-purchased-products";
import { ReservationProductPdfDetail } from "@/components/tracking/reservation-product-pdf-detail";
import {
  ContractLinkButton,
  ContractPdfModal,
  useContractPdfModal,
} from "@/components/tracking/contract-pdf-modal";

export const TRACKING_PAGE_TOP = "pt-28 md:pt-32";

export function TrackingPageShell({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <main
      className={`flex-1 bg-black px-4 pb-16 text-white md:px-8 ${TRACKING_PAGE_TOP} ${className}`}
    >
      {children}
    </main>
  );
}

export const ReservationOrderDocument = forwardRef<
  HTMLDivElement,
  {
    data: TrackingData;
    showCoupleHeader?: boolean;
    sectionsTagsOnly?: boolean;
    includeProductDetails?: boolean;
    hideContractLink?: boolean;
  }
>(function ReservationOrderDocument(
  {
    data,
    showCoupleHeader = true,
    sectionsTagsOnly = false,
    includeProductDetails = false,
    hideContractLink = false,
  },
  ref,
) {
  const contractModal = useContractPdfModal();

  return (
    <>
      <div ref={ref} className="mx-auto max-w-5xl">
        {showCoupleHeader ? <CoupleOrderHeader data={data} /> : null}

        <section className={showCoupleHeader ? "mt-5" : "mt-0"}>
          <SectionHeading icon={Camera}>Çekim Hizmeti</SectionHeading>
          <div className="mt-2 space-y-4">
            {data.items.map((item) => (
              <ShootServiceCard key={item.id || item.serviceAreaTitle} item={item} />
            ))}
          </div>
        </section>

        {data.notes ? (
          <section className="mt-10">
            <SectionHeading icon={NotebookPen}>Notlar</SectionHeading>
            <p data-pdf-block className="mt-2 whitespace-pre-line rounded-2xl border border-white/15 bg-[#0a0a0a] px-5 py-4 text-sm leading-relaxed text-zinc-200">
              {data.notes}
            </p>
          </section>
        ) : null}

        <section className="mt-10">
          <SectionHeading>Ödeme Planı</SectionHeading>
          <PaymentPlan data={data} />
        </section>

        <TrackingPurchasedProducts
          products={data.purchasedProducts}
          sectionsTagsOnly={sectionsTagsOnly}
          staticMode={includeProductDetails}
        />

        {includeProductDetails && data.purchasedProducts.length > 0 ? (
          <section className="mt-10">
            <SectionHeading>Ürün Detayları</SectionHeading>
            <div className="mt-5 space-y-8 sm:space-y-10">
              {data.purchasedProducts.map((product) => (
                <ReservationProductPdfDetail
                  key={product.shootTypeId}
                  product={product}
                />
              ))}
            </div>
          </section>
        ) : null}

        {hideContractLink ? null : (
          <ContractLinkButton onClick={contractModal.openModal} />
        )}
      </div>

      <ContractPdfModal open={contractModal.open} onClose={contractModal.closeModal} />
    </>
  );
});

export function TrackingProcessSection({ data }: { data: TrackingData }) {
  const currentIndex = RESERVATION_STATUS_ORDER.findIndex(
    (status) => status === data.timeline.find((step) => step.isCurrent)?.status,
  );

  return (
    <section className="mx-auto mt-12 max-w-5xl border-t border-white/10 pt-10">
      <SectionHeading>Süreç Takibi</SectionHeading>
      <p className="mt-2 text-sm text-zinc-400">
        Rezervasyonunuzun güncel aşamasını buradan takip edebilirsiniz.
      </p>
      <div className="mt-5 rounded-2xl border border-white/15 bg-[#0a0a0a] p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-zinc-400">Güncel durum</p>
          <p className="text-lg font-semibold text-amber-300">
            {data.statusLabel}
          </p>
        </div>
        <ol className="space-y-0">
          {RESERVATION_STATUS_ORDER.map((status, index) => {
            const step = data.timeline.find((entry) => entry.status === status);
            const isCompleted = step !== undefined;
            const isCurrent = step?.isCurrent ?? false;
            const isUpcoming = index > currentIndex;

            return (
              <li key={status} className="relative flex gap-4 pb-7 last:pb-0">
                {index < RESERVATION_STATUS_ORDER.length - 1 ? (
                  <span
                    className={`absolute left-[11px] top-6 h-full w-px ${
                      isCompleted && !isCurrent ? "bg-white/70" : "bg-white/10"
                    }`}
                  />
                ) : null}
                <span
                  className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                    isCurrent
                      ? "border-amber-300 bg-amber-300 text-black"
                      : isCompleted
                        ? "border-white bg-white text-black"
                        : "border-white/20 bg-transparent"
                  }`}
                >
                  {isCompleted && !isCurrent ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : isCurrent ? (
                    <span className="h-2 w-2 rounded-full bg-black" />
                  ) : null}
                </span>
                <p
                  className={`pt-0.5 font-medium ${
                    isUpcoming ? "text-zinc-600" : "text-white"
                  }`}
                >
                  {step?.label ?? RESERVATION_STATUS_LABELS[status]}
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

export function CustomerTrackingView({ data }: { data: TrackingData }) {
  return (
    <TrackingPageShell>
      <TrackingOrderBody data={data} />
    </TrackingPageShell>
  );
}

/** Yönetim panelindeki önizleme: sayfa kabuğu olmadan yalnızca içerik. */
export function TrackingOrderView({
  data,
  exportRef,
  sectionsTagsOnly = false,
  includeProductDetails = false,
}: {
  data: TrackingData;
  exportRef?: Ref<HTMLDivElement>;
  sectionsTagsOnly?: boolean;
  includeProductDetails?: boolean;
}) {
  return (
    <div className="min-w-0 pb-16 text-white">
      <TrackingOrderBody
        data={data}
        exportRef={exportRef}
        sectionsTagsOnly={sectionsTagsOnly}
        includeProductDetails={includeProductDetails}
      />
    </div>
  );
}

function TrackingOrderBody({
  data,
  exportRef,
  sectionsTagsOnly = false,
  includeProductDetails = false,
}: {
  data: TrackingData;
  exportRef?: Ref<HTMLDivElement>;
  sectionsTagsOnly?: boolean;
  includeProductDetails?: boolean;
}) {
  const trackingData = normalizeTrackingData(data);

  return (
    <div ref={exportRef} className="mx-auto max-w-5xl">
      <CoupleOrderHeader data={trackingData} />
      <ReservationOrderDocument
        data={trackingData}
        showCoupleHeader={false}
        sectionsTagsOnly={sectionsTagsOnly}
        includeProductDetails={includeProductDetails}
        hideContractLink={includeProductDetails}
      />
    </div>
  );
}

function CoupleOrderHeader({ data }: { data: TrackingData }) {
  const coupleTitle = `${firstNameFromFullName(data.brideName)} & ${firstNameFromFullName(data.groomName)}`;

  return (
    <header data-pdf-couple data-pdf-block className="pb-2 pt-6 text-center sm:pt-10">
      <h1 className="font-couple text-3xl italic leading-none text-white sm:text-4xl md:text-5xl">
        {coupleTitle}
      </h1>

      <div className="mt-5 w-full space-y-2">
        <ContactPersonBar
          iconSrc="/bride.svg"
          name={formatPersonDisplayName(data.brideName)}
          phone={formatPhoneDisplay(data.bridePhone)}
          tc={data.brideTc}
        />
        <ContactPersonBar
          iconSrc="/groom.svg"
          name={formatPersonDisplayName(data.groomName)}
          phone={formatPhoneDisplay(data.groomPhone)}
          tc={data.groomTc}
        />
      </div>
    </header>
  );
}

function ContactPersonBar({
  iconSrc,
  name,
  phone,
  tc,
}: {
  iconSrc: string;
  name: string;
  phone: string;
  tc: string;
}) {
  return (
    <div className="rounded-xl border border-white/15 bg-[#0a0a0a] px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-zinc-400 sm:gap-x-6">
        <span className="inline-flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 p-1">
            <img
              src={iconSrc}
              alt=""
              className="h-full w-full object-contain brightness-0 invert"
            />
          </span>
          <span className="font-medium text-zinc-300">
            {name}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5">
          <Phone className="h-3 w-3 shrink-0" aria-hidden />
          <span className="whitespace-nowrap">{phone}</span>
        </span>
        {tc ? (
          <span className="inline-flex shrink-0 items-center gap-1.5">
            <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden />
            <span className="whitespace-nowrap tracking-wide">{tc}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

function SectionHeading({
  children,
  icon: Icon,
}: {
  children: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  if (Icon) {
    return (
      <div data-pdf-heading className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-zinc-500" aria-hidden />
        <h2 className="text-sm font-medium text-zinc-400">{children}</h2>
      </div>
    );
  }

  return (
    <h2 data-pdf-heading className="text-sm font-semibold uppercase tracking-[0.22em] text-zinc-400">
      {children}
    </h2>
  );
}

function ShootServiceCard({ item }: { item: TrackingData["items"][number] }) {
  const shootDateLabel = format(new Date(item.shootDate), "d MMMM yyyy", {
    locale: tr,
  });
  const shootContentLabel =
    item.shootContent.trim() || item.shootTypeLabel || "—";
  const locationLabel = item.location.trim() || "Belirlenecek";
  const coverageLabel = resolveFullDayStoryCoverageLabel(
    item.serviceAreaTitle,
    item.packageTitle,
    item.productSnapshot.packageTags,
    item.productSnapshot.serviceAreaSlug,
  );
  return (
    <article
      data-pdf-block
      className="relative rounded-2xl border border-white/15 bg-[#0a0a0a] p-5 sm:p-6"
    >
      {item.workflowFlags.deliveredAt ? (
        <span className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Teslim Edildi
        </span>
      ) : null}

      <div className="grid grid-cols-2 items-center gap-x-6 gap-y-5 sm:grid-cols-[1.5fr_1fr_1.3fr] sm:px-6">
        <div
          className={`col-span-2 min-w-0 sm:col-span-1 ${
            item.workflowFlags.deliveredAt ? "pt-7 sm:pt-0" : ""
          }`}
        >
          <h3
            className="break-words text-3xl font-bold leading-tight sm:text-4xl"
            style={{ color: item.accentColor }}
          >
            {item.serviceAreaTitle}
          </h3>
          <p className="mt-1 text-2xl font-medium leading-tight text-zinc-400 sm:text-3xl">
            {shootDateLabel}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-zinc-500 sm:text-sm">Paket Türü</p>
          <p
            className={`mt-0.5 break-words font-bold leading-snug text-zinc-400 ${
              coverageLabel ? "text-sm" : "text-base sm:text-lg"
            }`}
          >
            {coverageLabel || upperCaseTr(item.packageTitle) || "—"}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-zinc-500 sm:text-sm">Çekim İçeriği</p>
          <p className="mt-0.5 break-words text-base font-bold leading-snug text-white sm:text-lg">
            {upperCaseTr(shootContentLabel)}
          </p>
        </div>
      </div>

      <div className="mt-5 border-t border-white/10 pt-5">
        <div className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-xl bg-white/[0.04] px-4 py-4 sm:grid-cols-[1fr_1fr_1fr_1.5fr] sm:px-6">
          <ShootMetaBlock label="Hazır Olma" value={item.readyTime.trim() || "—"} />
          <ShootMetaBlock
            label={item.isOutdoor ? "Rize’den Çıkış" : "Başlangıç"}
            value={(item.isOutdoor ? item.departureTime : item.startTime) || "—"}
            labelClassName="text-green-500"
          />
          <ShootMetaBlock
            label={item.isOutdoor ? "Rize’ye Varış" : "Bitiş"}
            value={(item.isOutdoor ? item.arrivalTime : item.endTime) || "—"}
            labelClassName="text-red-500"
          />
          <ShootMetaBlock label="Çekim Yeri" value={locationLabel} />
        </div>
      </div>

      {item.workflow ? (
        <div className="mt-5 border-t border-white/10 pt-5">
          <p className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">
            Sipariş Durumu
          </p>
          <TrackingWorkflowTimeline
            workflow={item.workflow}
            stageTags={item.workflowStageTags}
            embedded
          />
        </div>
      ) : null}
    </article>
  );
}

/** Türkçe büyük harf; İngilizce "Prime" noktasız I ile yazılır. */
function upperCaseTr(value: string): string {
  return value
    .replace(/\bprime\b/gi, "PRIME")
    .toLocaleUpperCase("tr");
}

function ShootMetaBlock({
  label,
  value,
  labelClassName = "text-zinc-500",
}: {
  label: string;
  value: string;
  labelClassName?: string;
}) {
  return (
    <div className="min-w-0">
      <p className={`text-[11px] font-medium leading-snug sm:text-xs ${labelClassName}`}>
        {label.toLocaleUpperCase("tr")}
      </p>
      <p className="mt-0.5 break-words text-base font-bold leading-snug text-zinc-300 sm:text-lg">
        {value}
      </p>
    </div>
  );
}

const CANCELLATION_FEES = [
  {
    rate: CANCELLATION_FEE_RATE_WITHIN_30,
    note: "Rezervasyona 30 günden daha az kalan sürelerde uygulanır.",
  },
  {
    rate: CANCELLATION_FEE_RATE_BEYOND_30,
    note: "Rezervasyona 30 gün ve daha fazla kalan sürelerde uygulanır.",
  },
  {
    rate: CANCELLATION_FEE_RATE_FORCE_MAJEURE,
    note: FORCE_MAJEURE_CANCELLATION_NOTE,
  },
];

/** 1. satır: toplam, vadeler, kalan bakiye. 2. satır: küçük yazıyla cayma bedelleri. */
function PaymentPlan({ data }: { data: TrackingData }) {
  const discount = data.discountEnabled ? data.discountAmount : 0;
  const payable = data.totalPrice - discount;
  const paid = data.installments.reduce(
    (sum, row) => (row.paidAt ? sum + row.amount : sum),
    0,
  );
  const remaining = Math.max(0, payable - paid);

  return (
    // Hücre çizgileri: 1px boşluklardan görünen zemin rengi.
    <div
      data-pdf-block
      className="mt-5 overflow-hidden rounded-2xl border border-white/15 bg-[#222]"
    >
      <div className="flex flex-wrap gap-px">
        <PaymentCell
          label="Toplam Fiyat"
          caption={data.paymentTypeLabel}
          value={formatPrice(payable)}
        >
          {discount > 0 ? (
            <p className="mt-1 text-[11px] leading-snug text-zinc-400">
              <span className="line-through">{formatPrice(data.totalPrice)}</span>{" "}
              <span className="whitespace-nowrap text-emerald-400">
                −{formatPrice(discount)} indirim
              </span>
            </p>
          ) : null}
        </PaymentCell>
        {data.installments.map((row, index) => (
          <PaymentCell
            key={index}
            label={`${data.installments.length > 1 ? `${index + 1}. Vade` : "Vade"} · ${
              row.paidAt ? "Ödendi" : "Ödenecek"
            }`}
            caption={format(new Date(row.paidAt ?? row.dueDate), "d MMMM yyyy", {
              locale: tr,
            })}
            value={formatPrice(row.amount)}
            valueClassName={row.paidAt ? "text-emerald-400" : "text-red-400"}
          />
        ))}
        <PaymentCell
          label="Kalan Bakiye"
          caption={remaining === 0 ? "Ödeme tamamlandı" : undefined}
          value={formatPrice(remaining)}
        />
      </div>

      <div className="mt-px grid grid-cols-1 gap-px sm:grid-cols-3">
        {CANCELLATION_FEES.map((fee) => (
          <div key={fee.rate} className="bg-[#0a0a0a] px-4 py-2.5 sm:px-5">
            <p className="text-[11px] text-zinc-500">
              Cayma Bedeli %{Math.round(fee.rate * 100)}:{" "}
              <span className="font-medium text-zinc-300">
                {formatPrice(
                  calculateCancellationFeeAtRate(data.totalPrice, fee.rate),
                )}
              </span>
            </p>
            <p className="mt-0.5 text-[9px] leading-snug text-zinc-600">
              {fee.note}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function PaymentCell({
  label,
  caption,
  value,
  valueClassName = "text-white",
  children,
}: {
  label: string;
  caption?: string;
  value: string;
  valueClassName?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 flex-1 basis-[calc(50%-1px)] bg-[#0a0a0a] px-4 py-4 sm:basis-[7.5rem]">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 min-h-4 text-[11px] leading-4 text-zinc-400">
        {caption}
      </p>
      <p className={`mt-2 text-lg font-semibold sm:text-xl ${valueClassName}`}>
        {value}
      </p>
      {children}
    </div>
  );
}
