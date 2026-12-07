"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import { Plus } from "lucide-react";

type DashboardData = {
  stats: {
    pendingRequests: number;
    activeReservations: number;
  };
  todayShoots: {
    id: string;
    itemId: string;
    customerName: string;
    shootDate: string;
    packageTitle: string;
  }[];
  upcomingShoots: {
    id: string;
    itemId: string;
    customerName: string;
    shootDate: string;
    packageTitle: string;
  }[];
};

export function DashboardClient() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/dashboard")
      .then((res) => res.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <p className="text-zinc-400">Yükleniyor...</p>;
  }

  if (!data) {
    return <p className="text-red-400">Dashboard yüklenemedi.</p>;
  }

  return (
    <div className="min-w-0 space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white sm:text-2xl">Dashboard</h1>
          <p className="mt-1 text-sm text-zinc-400">Genel özet ve uyarılar</p>
        </div>
        <Link
          href="/admin/rezervasyonlar/yeni"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-zinc-200 sm:w-auto"
        >
          <Plus className="h-4 w-4" aria-hidden />
          Yeni Rezervasyon
        </Link>
      </div>

      <div className="grid-safe grid gap-4 sm:grid-cols-2">
        {[
          {
            label: "Bekleyen Talepler",
            value: data.stats.pendingRequests,
            href: "/admin/talepler",
          },
          {
            label: "Aktif Rezervasyonlar",
            value: data.stats.activeReservations,
            href: "/admin/rezervasyonlar",
          },
        ].map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="rounded-2xl border border-white/10 bg-[#0f0f0f] p-5 transition-colors hover:border-white/20"
          >
            <p className="text-sm text-zinc-400">{card.label}</p>
            <p className="mt-2 text-3xl font-semibold text-white">{card.value}</p>
          </Link>
        ))}
      </div>

      <div className="grid-safe grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-[#0f0f0f] p-5">
          <h2 className="text-lg font-semibold text-white">Bugünkü Çekimler</h2>
          {data.todayShoots.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">Bugün çekim yok.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {data.todayShoots.map((shoot) => (
                <li key={shoot.itemId}>
                  <Link
                    href={`/admin/rezervasyonlar/${shoot.id}`}
                    className="block rounded-xl border border-white/5 px-4 py-3 hover:bg-white/5"
                  >
                    <p className="break-words font-medium text-white">
                      {shoot.customerName}
                    </p>
                    <p className="break-words text-sm text-zinc-400">
                      {shoot.packageTitle}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#0f0f0f] p-5">
          <h2 className="text-lg font-semibold text-white">Yaklaşan Çekimler</h2>
          {data.upcomingShoots.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">Yaklaşan çekim yok.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {data.upcomingShoots.map((shoot) => (
                <li key={shoot.itemId}>
                  <Link
                    href={`/admin/rezervasyonlar/${shoot.id}`}
                    className="block rounded-xl border border-white/5 px-4 py-3 hover:bg-white/5"
                  >
                    <p className="break-words font-medium text-white">
                      {shoot.customerName}
                    </p>
                    <p className="break-words text-sm text-zinc-400">
                      {format(new Date(shoot.shootDate), "d MMMM yyyy", {
                        locale: tr,
                      })}{" "}
                      — {shoot.packageTitle}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
