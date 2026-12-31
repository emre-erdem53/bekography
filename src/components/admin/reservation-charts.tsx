"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { dateKey } from "@/lib/reservation-list-filters";

const MONTHS = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
];
const PLOT_HEIGHT = 270;

export type ChartReservation = {
  status: string;
  items: {
    shootDate: string;
    shootType: {
      package: {
        serviceArea: { title: string; accentColor?: string; sortOrder?: number };
      };
    };
  }[];
};

type Service = { title: string; color: string; order: number; count: number };
type MonthColumn = { month: number; counts: Record<string, number> };

function buildChartData(reservations: ChartReservation[], today: string) {
  const year = today.slice(0, 4);
  const firstMonth = Number(today.slice(5, 7)) - 1;
  const services = new Map<string, Service>();
  const months: MonthColumn[] = [];
  for (let month = firstMonth; month < 12; month += 1) {
    months.push({ month, counts: {} });
  }
  let nextYears = 0;

  for (const reservation of reservations) {
    if (reservation.status === "taslak" || reservation.status === "iptal") {
      continue;
    }
    for (const item of reservation.items) {
      const date = dateKey(item.shootDate);
      if (date < today) continue;
      if (date.slice(0, 4) !== year) {
        nextYears += 1;
        continue;
      }
      const area = item.shootType.package.serviceArea;
      const service = services.get(area.title) ?? {
        title: area.title,
        color: area.accentColor || "#a1a1aa",
        order: area.sortOrder ?? 0,
        count: 0,
      };
      service.count += 1;
      services.set(area.title, service);
      const column = months[Number(date.slice(5, 7)) - 1 - firstMonth];
      column.counts[area.title] = (column.counts[area.title] ?? 0) + 1;
    }
  }

  const list = [...services.values()].sort((a, b) => a.order - b.order);
  return {
    year,
    months,
    services: list,
    total: list.reduce((sum, service) => sum + service.count, 0),
    nextYears,
  };
}

/** Bugünden yıl sonuna kadar olan çekimler; listedeki filtrelerden etkilenmez. */
export function ReservationCharts({
  reservations,
  today,
}: {
  reservations: ChartReservation[];
  today: string;
}) {
  const data = useMemo(
    () => buildChartData(reservations, today),
    [reservations, today],
  );

  if (data.total === 0) {
    return (
      <section className="rounded-2xl border border-white/10 bg-[#0f0f0f] px-5 py-8 text-center">
        <p className="text-sm text-zinc-300">
          {data.year} yılının kalanında planlanmış çekim yok.
        </p>
        {data.nextYears > 0 ? (
          <p className="mt-1 text-sm text-zinc-500">
            Sonraki yıllara ait {data.nextYears} çekim aşağıdaki listede;
            grafikler yeni yılla birlikte dolacak.
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <MonthlyChart
        year={data.year}
        months={data.months}
        services={data.services}
      />
      <ServicePie
        year={data.year}
        services={data.services}
        total={data.total}
      />
    </div>
  );
}

function niceScale(max: number) {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000];
  const step = steps.find((candidate) => max / candidate <= 4) ?? max;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let tick = 0; tick <= top; tick += step) ticks.push(tick);
  return { top, ticks };
}

function MonthlyChart({
  year,
  months,
  services,
}: {
  year: string;
  months: MonthColumn[];
  services: Service[];
}) {
  const [layout, setLayout] = useState<"stacked" | "grouped">("stacked");
  const [order, setOrder] = useState<"month" | "count">("month");
  const [hidden, setHidden] = useState<string[]>([]);
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [tooltipLeft, setTooltipLeft] = useState(0);
  const plotRef = useRef<HTMLDivElement>(null);

  const visible = services.filter((service) => !hidden.includes(service.title));
  const columns = months.map((column) => ({
    ...column,
    total: visible.reduce(
      (sum, service) => sum + (column.counts[service.title] ?? 0),
      0,
    ),
  }));
  if (order === "count") {
    columns.sort((a, b) => b.total - a.total || a.month - b.month);
  }
  const totalVisible = columns.reduce((sum, column) => sum + column.total, 0);
  const { top, ticks } = niceScale(
    Math.max(
      1,
      ...columns.map((column) =>
        layout === "stacked"
          ? column.total
          : Math.max(
              0,
              ...visible.map((service) => column.counts[service.title] ?? 0),
            ),
      ),
    ),
  );
  const activeMonth = pinned ?? hovered;
  const active = columns.find((column) => column.month === activeMonth);
  const columnWidth =
    layout === "grouped" ? Math.max(52, visible.length * 12 + 16) : 52;

  useEffect(() => {
    if (pinned === null) return;
    function release(event: Event) {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (
        event instanceof PointerEvent &&
        plotRef.current?.contains(event.target as Node)
      ) {
        return;
      }
      setPinned(null);
    }
    window.addEventListener("keydown", release);
    window.addEventListener("pointerdown", release);
    return () => {
      window.removeEventListener("keydown", release);
      window.removeEventListener("pointerdown", release);
    };
  }, [pinned]);

  // Sütunlar yer değiştirince ayrıntı kutusu eski yerinde kalmasın.
  function clearActive() {
    setPinned(null);
    setHovered(null);
  }

  function place(element: HTMLElement) {
    const plot = plotRef.current?.getBoundingClientRect();
    if (!plot) return;
    const rect = element.getBoundingClientRect();
    const half = 100;
    const center = rect.left + rect.width / 2 - plot.left;
    setTooltipLeft(
      Math.min(Math.max(center, half), Math.max(half, plot.width - half)),
    );
  }

  return (
    <section
      aria-label={`${year} aylara göre çekimler`}
      className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#0f0f0f] p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-semibold text-white">
            Aylara ve hizmete göre çekimler
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Her sütun bir ay, renkler hizmet. Ayrıntı için sütunun üzerine
            gelin, sabitlemek için tıklayın.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <div className="flex rounded-xl border border-white/10 bg-black p-0.5">
            {(
              [
                ["stacked", "Yığılmış"],
                ["grouped", "Yan yana"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={layout === value}
                onClick={() => {
                  setLayout(value);
                  clearActive();
                }}
                className={`whitespace-nowrap rounded-[10px] px-3 py-1.5 text-xs font-medium transition ${
                  layout === value
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative">
            <select
              value={order}
              onChange={(event) => {
                setOrder(event.target.value as "month" | "count");
                clearActive();
              }}
              aria-label="Grafik sıralaması"
              className="h-full appearance-none rounded-xl border border-white/10 bg-black py-1.5 pl-3 pr-8 text-xs text-white outline-none focus:border-white/30"
            >
              <option value="month">Aya göre</option>
              <option value="count">Çekim sayısına göre</option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
              aria-hidden
            />
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {services.map((service) => {
          const isHidden = hidden.includes(service.title);
          return (
            <button
              key={service.title}
              type="button"
              aria-pressed={!isHidden}
              title={`${service.title} ${isHidden ? "göster" : "gizle"}`}
              onClick={() =>
                setHidden((current) =>
                  isHidden
                    ? current.filter((title) => title !== service.title)
                    : [...current, service.title],
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-xs transition hover:border-white/30 ${
                isHidden ? "text-zinc-600 line-through" : "text-zinc-300"
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  backgroundColor: isHidden ? "transparent" : service.color,
                  boxShadow: `inset 0 0 0 1.5px ${service.color}`,
                }}
                aria-hidden
              />
              {service.title}
            </button>
          );
        })}
      </div>

      <div
        ref={plotRef}
        className="relative mt-4 flex"
        onMouseLeave={() => setHovered(null)}
      >
        <div
          className="relative mt-6 w-7 shrink-0"
          style={{ height: PLOT_HEIGHT }}
          aria-hidden
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-2 translate-y-1/2 text-[11px] tabular-nums text-zinc-500"
              style={{ bottom: (tick / top) * PLOT_HEIGHT }}
            >
              {tick}
            </span>
          ))}
        </div>

        <div
          className="min-w-0 flex-1 overflow-x-auto pb-1"
          onScroll={clearActive}
        >
          <div
            className="relative flex pt-6"
            style={{ minWidth: columns.length * columnWidth }}
          >
            <div
              className="pointer-events-none absolute inset-x-0 top-6"
              style={{ height: PLOT_HEIGHT }}
              aria-hidden
            >
              {ticks.map((tick) => (
                <span
                  key={tick}
                  className={`absolute inset-x-0 h-px ${tick === 0 ? "bg-white/20" : "bg-white/[0.06]"}`}
                  style={{ bottom: (tick / top) * PLOT_HEIGHT }}
                />
              ))}
            </div>

            {columns.map((column) => {
              const segments = visible.filter(
                (service) => column.counts[service.title],
              );
              const tallest =
                layout === "stacked"
                  ? column.total
                  : Math.max(
                      0,
                      ...segments.map((service) => column.counts[service.title]),
                    );
              const dimmed =
                activeMonth !== null && activeMonth !== column.month;
              return (
                <button
                  key={column.month}
                  type="button"
                  aria-label={`${MONTHS[column.month]}: ${column.total} çekim${segments
                    .map(
                      (service) =>
                        `, ${service.title} ${column.counts[service.title]}`,
                    )
                    .join("")}`}
                  onMouseEnter={(event) => {
                    if (pinned !== null) return;
                    place(event.currentTarget);
                    setHovered(column.month);
                  }}
                  onFocus={(event) => {
                    if (pinned !== null) return;
                    place(event.currentTarget);
                    setHovered(column.month);
                  }}
                  onBlur={() => setHovered(null)}
                  onClick={(event) => {
                    place(event.currentTarget);
                    setPinned((current) =>
                      current === column.month ? null : column.month,
                    );
                  }}
                  className="relative min-w-0 flex-1 rounded-lg px-1 outline-none focus-visible:bg-white/[0.04]"
                >
                  <span
                    className={`relative mx-auto flex items-end justify-center gap-0.5 transition-opacity ${dimmed ? "opacity-40" : ""}`}
                    style={{ height: PLOT_HEIGHT }}
                  >
                    {column.total > 0 ? (
                      <span
                        className="absolute inset-x-0 text-center text-xs font-semibold tabular-nums text-zinc-200"
                        style={{ bottom: (tallest / top) * PLOT_HEIGHT + 5 }}
                      >
                        {column.total}
                      </span>
                    ) : null}
                    {layout === "stacked" ? (
                      <span className="flex w-full max-w-10 flex-col-reverse">
                        {segments.map((service, index) => (
                          <span
                            key={service.title}
                            className={
                              index === segments.length - 1 ? "rounded-t" : ""
                            }
                            style={{
                              height:
                                (column.counts[service.title] / top) *
                                PLOT_HEIGHT,
                              backgroundColor: service.color,
                              // Parçalar arasında 2px zemin rengi boşluk
                              borderTop:
                                index === segments.length - 1
                                  ? undefined
                                  : "2px solid #0f0f0f",
                            }}
                          />
                        ))}
                      </span>
                    ) : (
                      segments.map((service) => (
                        <span
                          key={service.title}
                          className="w-full max-w-4 rounded-t"
                          style={{
                            height:
                              (column.counts[service.title] / top) *
                              PLOT_HEIGHT,
                            backgroundColor: service.color,
                          }}
                        />
                      ))
                    )}
                  </span>
                  <span className="mt-2 block text-center text-[11px] text-zinc-400">
                    {MONTHS[column.month].slice(0, 3)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {active ? (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 w-[200px] -translate-x-1/2 rounded-xl border border-white/15 bg-[#1a1a1a] p-3 text-xs shadow-xl"
            style={{ left: tooltipLeft }}
          >
            <p className="flex justify-between gap-3 font-semibold text-white">
              <span>
                {MONTHS[active.month]} {year}
              </span>
              <span className="tabular-nums">{active.total} çekim</span>
            </p>
            <ul className="mt-2 space-y-1">
              {visible
                .filter((service) => active.counts[service.title])
                .map((service) => (
                  <li
                    key={service.title}
                    className="flex items-center gap-2 text-zinc-300"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: service.color }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {service.title}
                    </span>
                    <span className="tabular-nums">
                      {active.counts[service.title]}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        ) : null}
      </div>

      <p className="mt-auto pt-3 text-xs text-zinc-500">
        Bugünden {year} sonuna kadar · {totalVisible} çekim
      </p>
    </section>
  );
}

const PIE_RADIUS = 90;

function slicePath(start: number, end: number): string {
  const point = (fraction: number) => {
    const angle = fraction * 2 * Math.PI - Math.PI / 2;
    return `${(PIE_RADIUS * Math.cos(angle)).toFixed(3)} ${(PIE_RADIUS * Math.sin(angle)).toFixed(3)}`;
  };
  return `M0 0L${point(start)}A${PIE_RADIUS} ${PIE_RADIUS} 0 ${end - start > 0.5 ? 1 : 0} 1 ${point(end)}Z`;
}

function ServicePie({
  year,
  services,
  total,
}: {
  year: string;
  services: Service[];
  total: number;
}) {
  const [active, setActive] = useState<string | null>(null);
  const ranked = [...services].sort((a, b) => b.count - a.count);
  const slices = ranked.map((service, index) => {
    const before = ranked
      .slice(0, index)
      .reduce((sum, entry) => sum + entry.count, 0);
    const start = before / total;
    const share = service.count / total;
    const middle = (start + share / 2) * 2 * Math.PI - Math.PI / 2;
    return {
      ...service,
      share,
      start,
      labelX: 58 * Math.cos(middle),
      labelY: 58 * Math.sin(middle),
    };
  });

  return (
    <section
      aria-label={`${year} hizmet dağılımı`}
      className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#0f0f0f] p-4 sm:p-5"
    >
      <h2 className="font-semibold text-white">Hizmet dağılımı</h2>
      <p className="mt-0.5 text-xs text-zinc-500">
        Bugünden {year} sonuna kadar · {total} çekim
      </p>

      <div className="mt-4 flex flex-1 flex-col items-center justify-center gap-5 sm:flex-row xl:flex-col">
        <svg
          viewBox="-96 -96 192 192"
          className="h-44 w-44 shrink-0"
          role="img"
          aria-label={slices
            .map((slice) => `${slice.title}: ${slice.count}`)
            .join(", ")}
          onMouseLeave={() => setActive(null)}
        >
          {slices.map((slice) => (
            <g
              key={slice.title}
              onMouseEnter={() => setActive(slice.title)}
              className="transition-opacity"
              opacity={active && active !== slice.title ? 0.35 : 1}
            >
              <title>{`${slice.title}: ${slice.count} çekim (%${Math.round(slice.share * 100)})`}</title>
              {slices.length === 1 ? (
                <circle r={PIE_RADIUS} fill={slice.color} />
              ) : (
                <path
                  d={slicePath(slice.start, slice.start + slice.share)}
                  fill={slice.color}
                  stroke="#0f0f0f"
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              )}
              {slice.share >= 0.08 ? (
                <text
                  x={slices.length === 1 ? 0 : slice.labelX}
                  y={slices.length === 1 ? 0 : slice.labelY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#0a0a0a"
                  fontSize={13}
                  fontWeight={700}
                  pointerEvents="none"
                >
                  %{Math.round(slice.share * 100)}
                </text>
              ) : null}
            </g>
          ))}
        </svg>

        <ul className="w-full min-w-0 space-y-0.5 text-sm">
          {slices.map((slice) => (
            <li
              key={slice.title}
              onMouseEnter={() => setActive(slice.title)}
              onMouseLeave={() => setActive(null)}
              className={`flex items-center gap-2.5 rounded-lg px-2 py-1 transition ${
                active === slice.title ? "bg-white/[0.06]" : ""
              }`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: slice.color }}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-zinc-300">
                {slice.title}
              </span>
              <span className="tabular-nums text-white">{slice.count}</span>
              <span className="w-10 text-right text-xs tabular-nums text-zinc-500">
                %{Math.round(slice.share * 100)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
