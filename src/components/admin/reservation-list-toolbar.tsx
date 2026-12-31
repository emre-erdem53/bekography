"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { usePaymentTypeCopy } from "@/components/site-settings-provider";
import {
  buildDatePresets,
  countActiveFilters,
  EMPTY_FILTERS,
  type MediaFilter,
  type PaymentStatusFilter,
  type ReservationFilters,
  type ReservationSortMode,
} from "@/lib/reservation-list-filters";

const MEDIA_OPTIONS: Array<{ value: MediaFilter; label: string }> = [
  { value: "all", label: "Tümü" },
  { value: "Fotoğraf", label: "Fotoğraf" },
  { value: "Video", label: "Video" },
  { value: "Fotoğraf + Video", label: "Fotoğraf + Video" },
];

const PAYMENT_STATUS_OPTIONS: Array<{
  value: PaymentStatusFilter;
  label: string;
}> = [
  { value: "all", label: "Tümü" },
  { value: "due", label: "Bakiyesi olan" },
  { value: "overdue", label: "Vadesi geçen" },
  { value: "paid", label: "Ödemesi tamamlanan" },
];

export type ServiceOption = { title: string; color: string };

export function ReservationListToolbar({
  query,
  onQueryChange,
  sortMode,
  sortOptions,
  onSortChange,
  filters,
  onFiltersChange,
  serviceOptions,
  today,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  sortMode: ReservationSortMode;
  sortOptions: Array<{ value: ReservationSortMode; label: string }>;
  onSortChange: (mode: ReservationSortMode) => void;
  filters: ReservationFilters;
  onFiltersChange: (filters: ReservationFilters) => void;
  serviceOptions: ServiceOption[];
  today: string;
}) {
  const { labels: paymentLabels } = usePaymentTypeCopy();
  const [open, setOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const activeCount = countActiveFilters(filters);
  const patch = (next: Partial<ReservationFilters>) =>
    onFiltersChange({ ...filters, ...next });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        event.key !== "/" ||
        target?.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? "")
      ) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <section aria-label="Arama ve filtreler" className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden
          />
          <input
            ref={searchRef}
            type="search"
            aria-label="Rezervasyon ara"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="İsim, telefon, çekim yeri veya paket ara..."
            className="w-full rounded-xl border border-white/10 bg-[#0f0f0f] py-2.5 pl-10 pr-4 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-white/30"
          />
        </label>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <select
              value={sortMode}
              onChange={(event) =>
                onSortChange(event.target.value as ReservationSortMode)
              }
              aria-label="Sıralama"
              className="h-full w-full appearance-none rounded-xl border border-white/10 bg-[#0f0f0f] py-2.5 pl-3.5 pr-9 text-sm text-white outline-none focus:border-white/30"
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden
            />
          </div>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="rezervasyon-filtreleri"
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition ${
              open || activeCount > 0
                ? "border-white/30 bg-white/10 text-white"
                : "border-white/10 bg-[#0f0f0f] text-zinc-300 hover:border-white/25 hover:text-white"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            Filtrele
            {activeCount > 0 ? (
              <span className="rounded-full bg-white px-1.5 text-xs font-semibold tabular-nums text-black">
                {activeCount}
              </span>
            ) : null}
            <ChevronDown
              className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
              aria-hidden
            />
          </button>
        </div>
      </div>

      {open ? (
        <div
          id="rezervasyon-filtreleri"
          className="space-y-5 rounded-2xl border border-white/10 bg-[#0f0f0f] p-4 sm:p-5"
        >
          <FilterGroup label="Çekim tarihi">
            <div className="grid max-w-md grid-cols-2 gap-2">
              <DateField
                label="Başlangıç"
                value={filters.from}
                max={filters.to}
                onChange={(from) => patch({ from })}
              />
              <DateField
                label="Bitiş"
                value={filters.to}
                min={filters.from}
                onChange={(to) => patch({ to })}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {buildDatePresets(today).map((preset) => {
                const active =
                  filters.from === preset.from && filters.to === preset.to;
                return (
                  <Chip
                    key={preset.label}
                    active={active}
                    onClick={() =>
                      patch(
                        active
                          ? { from: "", to: "" }
                          : { from: preset.from, to: preset.to },
                      )
                    }
                  >
                    {preset.label}
                  </Chip>
                );
              })}
            </div>
          </FilterGroup>

          {serviceOptions.length > 1 ? (
            <FilterGroup label="Hizmet">
              <div className="flex flex-wrap gap-2">
                {serviceOptions.map((service) => {
                  const active = filters.services.includes(service.title);
                  return (
                    <Chip
                      key={service.title}
                      active={active}
                      onClick={() =>
                        patch({
                          services: active
                            ? filters.services.filter(
                                (title) => title !== service.title,
                              )
                            : [...filters.services, service.title],
                        })
                      }
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: service.color }}
                        aria-hidden
                      />
                      {service.title}
                    </Chip>
                  );
                })}
              </div>
            </FilterGroup>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-3">
            <FilterGroup label="Çekim içeriği">
              <ChoiceChips
                options={MEDIA_OPTIONS}
                value={filters.media}
                onChange={(media) => patch({ media })}
              />
            </FilterGroup>
            <FilterGroup label="Ödeme durumu">
              <ChoiceChips
                options={PAYMENT_STATUS_OPTIONS}
                value={filters.paymentStatus}
                onChange={(paymentStatus) => patch({ paymentStatus })}
              />
            </FilterGroup>
            <FilterGroup label="Ödeme tipi">
              <ChoiceChips
                options={[
                  { value: "all" as const, label: "Tümü" },
                  { value: "pesin" as const, label: paymentLabels.pesin },
                  { value: "taksitli" as const, label: paymentLabels.taksitli },
                  { value: "vadeli" as const, label: paymentLabels.vadeli },
                ]}
                value={filters.paymentType}
                onChange={(paymentType) => patch({ paymentType })}
              />
            </FilterGroup>
          </div>

          {activeCount > 0 ? (
            <button
              type="button"
              onClick={() => onFiltersChange(EMPTY_FILTERS)}
              className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden />
              Filtreleri temizle
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function FilterGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="min-w-0">
      <p className="mb-2 text-xs font-medium text-zinc-400">{label}</p>
      {children}
    </div>
  );
}

function DateField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="min-w-0">
      <span className="mb-1 block text-[11px] text-zinc-500">{label}</span>
      <input
        type="date"
        value={value}
        min={min || undefined}
        max={max || undefined}
        onChange={(event) => onChange(event.target.value)}
        className="w-full min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2 text-sm text-white outline-none focus:border-white/30"
      />
    </label>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
        active
          ? "border-white bg-white text-black"
          : "border-white/15 text-zinc-300 hover:border-white/35 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Chip
          key={option.value}
          active={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Chip>
      ))}
    </div>
  );
}
