"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type {
  PackageData,
  ServiceAreaData,
  ShootTypeData,
} from "@/lib/package-types";
import { PackageDetailSheet } from "@/components/packages/package-detail-sheet";
import { PackageAccordion } from "@/components/packages/package-accordion";
import { ServiceAreasGrid } from "@/components/packages/service-areas-grid";
import { PackagesBundleDiscountNote } from "@/components/packages/packages-bundle-discount-note";
import { PackagesPageHeader } from "@/components/packages/packages-page-header";
import { PACKAGES_PAGE_MAIN_OFFSET_CLASS } from "@/lib/packages-page-layout";
import {
  buildShootTypeLinkKey,
  findShootTypeByLinkKey,
  PACKAGE_LINK_PARAM,
  SERVICE_AREA_LINK_PARAM,
} from "@/lib/package-links";

/** Paket listesindeki seçimi adres çubuğuna yazar (sayfa yenilenmeden). */
function writePackagesUrl(
  params: Record<string, string | null>,
  mode: "push" | "replace" = "replace",
) {
  const url = new URL(window.location.href);
  url.searchParams.delete("intro");
  url.searchParams.delete("skipIntro");
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (next === `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    return;
  }
  if (mode === "push") window.history.pushState(window.history.state, "", next);
  else window.history.replaceState(window.history.state, "", next);
}

const ACCORDION_ANIMATION_MS = 320;

type ScrollAnchor = {
  element: HTMLElement;
  viewportTop: number;
};

/** Accordion açılıp kapanırken tıklanan başlığın viewport konumunu sabit tutar. */
function lockElementViewportPosition(
  anchor: ScrollAnchor,
  durationMs = ACCORDION_ANIMATION_MS,
) {
  const { element, viewportTop } = anchor;
  const startedAt = performance.now();
  let frameId = 0;

  const previousScrollBehavior = document.documentElement.style.scrollBehavior;
  document.documentElement.style.scrollBehavior = "auto";

  const tick = () => {
    const delta = element.getBoundingClientRect().top - viewportTop;
    if (Math.abs(delta) > 0.5) {
      window.scrollBy({ top: delta, left: 0, behavior: "auto" });
    }

    if (performance.now() - startedAt < durationMs) {
      frameId = window.requestAnimationFrame(tick);
      return;
    }

    document.documentElement.style.scrollBehavior = previousScrollBehavior;
  };

  frameId = window.requestAnimationFrame(tick);

  return () => {
    window.cancelAnimationFrame(frameId);
    document.documentElement.style.scrollBehavior = previousScrollBehavior;
  };
}

const sectionClass = "scroll-mt-24 bg-black pb-6 text-white";

type PackagesHeroProps = {
  /** Hizmet alanı listesi: accordion ile paketler yerinde açılır. */
  serviceAreas?: ServiceAreaData[];
  /** Tek hizmet alanı: paketler kompakt listelenir. */
  serviceArea?: ServiceAreaData;
  variant?: "page" | "section";
  visible?: boolean;
};

export function PackagesHero({
  serviceAreas,
  serviceArea,
  variant = "page",
  visible = true,
}: PackagesHeroProps) {
  const scrollAnchorRef = useRef<ScrollAnchor | null>(null);
  const scrollLockCleanupRef = useRef<(() => void) | null>(null);
  const [expandedServiceAreaId, setExpandedServiceAreaId] = useState<
    string | null
  >(null);
  const [detailServiceArea, setDetailServiceArea] =
    useState<ServiceAreaData | null>(null);
  const [detailPackage, setDetailPackage] = useState<PackageData | null>(null);
  const [detailShootType, setDetailShootType] = useState<ShootTypeData | null>(
    null,
  );

  const isSingleServiceArea = Boolean(serviceArea);
  const isPackagesListPage = variant === "page" && !isSingleServiceArea;
  const syncUrl = isPackagesListPage;

  // Paylaşılan linkten (/paketler?paket=... veya ?alan=...) gelindiyse ilgili
  // hizmet alanını aç ve paket detayını göster. Geri tuşu da detayı kapatır.
  useEffect(() => {
    if (!syncUrl || !serviceAreas?.length) return;

    function applyFromUrl() {
      const params = new URLSearchParams(window.location.search);
      const packageKey = params.get(PACKAGE_LINK_PARAM);
      const areaSlug = params.get(SERVICE_AREA_LINK_PARAM);
      const match = packageKey
        ? findShootTypeByLinkKey(serviceAreas ?? [], packageKey)
        : null;

      if (match) {
        setExpandedServiceAreaId(match.serviceArea.id);
        setDetailServiceArea(match.serviceArea);
        setDetailPackage(match.package);
        setDetailShootType(match.shootType);
        return;
      }

      setDetailServiceArea(null);
      setDetailPackage(null);
      setDetailShootType(null);
      const area = areaSlug
        ? serviceAreas?.find((entry) => entry.slug === areaSlug)
        : null;
      setExpandedServiceAreaId(area?.id ?? null);
      if (area) {
        window.requestAnimationFrame(() => {
          document
            .getElementById(`hizmet-${area.slug}`)
            ?.scrollIntoView({ block: "start" });
        });
      }
    }

    applyFromUrl();
    window.addEventListener("popstate", applyFromUrl);
    return () => window.removeEventListener("popstate", applyFromUrl);
  }, [syncUrl, serviceAreas]);

  function handleToggleServiceArea(
    serviceAreaId: string,
    cardElement: HTMLElement,
  ) {
    scrollLockCleanupRef.current?.();
    scrollAnchorRef.current = {
      element: cardElement,
      viewportTop: cardElement.getBoundingClientRect().top,
    };
    const willExpand = expandedServiceAreaId !== serviceAreaId;
    setExpandedServiceAreaId(willExpand ? serviceAreaId : null);
    if (syncUrl) {
      const area = serviceAreas?.find((entry) => entry.id === serviceAreaId);
      writePackagesUrl({
        [SERVICE_AREA_LINK_PARAM]: willExpand ? (area?.slug ?? null) : null,
        [PACKAGE_LINK_PARAM]: null,
      });
    }
  }

  useLayoutEffect(() => {
    const anchor = scrollAnchorRef.current;
    if (!anchor) return;

    scrollLockCleanupRef.current = lockElementViewportPosition(anchor);

    return () => {
      scrollLockCleanupRef.current?.();
      scrollLockCleanupRef.current = null;
      scrollAnchorRef.current = null;
    };
  }, [expandedServiceAreaId]);

  function handleSelectShootType(
    area: ServiceAreaData,
    pkg: PackageData,
    shootType: ShootTypeData,
  ) {
    setDetailServiceArea(area);
    setDetailPackage(pkg);
    setDetailShootType(shootType);
    if (syncUrl) {
      writePackagesUrl(
        {
          [SERVICE_AREA_LINK_PARAM]: null,
          [PACKAGE_LINK_PARAM]: buildShootTypeLinkKey(area, pkg, shootType),
        },
        "push",
      );
    }
  }

  function handleSelectShootTypeSingle(
    pkg: PackageData,
    shootType: ShootTypeData,
  ) {
    if (!serviceArea) return;
    handleSelectShootType(serviceArea, pkg, shootType);
  }

  function handleCloseDetail() {
    const closingArea = detailServiceArea;
    setDetailServiceArea(null);
    setDetailPackage(null);
    setDetailShootType(null);
    if (syncUrl) {
      writePackagesUrl({
        [PACKAGE_LINK_PARAM]: null,
        [SERVICE_AREA_LINK_PARAM]: closingArea?.slug ?? null,
      });
    }
  }

  const activeDetailArea = detailServiceArea ?? serviceArea ?? null;

  const inner = (
    <>
      <motion.div
        initial={variant === "section" && !visible ? { opacity: 0, y: 24 } : false}
        animate={
          variant === "section"
            ? visible
              ? { opacity: 1, y: 0 }
              : { opacity: 0, y: 24 }
            : { opacity: 1, y: 0 }
        }
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className={`mx-auto w-full max-w-2xl px-4 sm:max-w-3xl sm:px-6 lg:max-w-3xl ${
          variant === "section" ? "pb-6 pt-16" : "pb-16 pt-0"
        } ${variant === "section" && !visible ? "pointer-events-none" : ""}`}
      >
        {isPackagesListPage ? (
          <PackagesPageHeader />
        ) : isSingleServiceArea ? (
          <div className="text-center">
            <span className="inline-block rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-400">
              Paketler
            </span>
            <h1 className="mt-5 text-3xl font-semibold md:text-4xl">
              {serviceArea!.title}
            </h1>
          </div>
        ) : (
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Paketler
            </p>
            <h1 className="mt-3 text-3xl font-semibold md:text-4xl lg:text-5xl">
              Paket Oluştur
            </h1>
          </div>
        )}

        {isSingleServiceArea ? (
          <PackageAccordion
            serviceArea={serviceArea!}
            onSelectShootType={handleSelectShootTypeSingle}
          />
        ) : (
          <>
            <ServiceAreasGrid
              serviceAreas={serviceAreas ?? []}
              expandedServiceAreaId={expandedServiceAreaId}
              onToggleServiceArea={handleToggleServiceArea}
              onSelectShootType={handleSelectShootType}
            />
            <PackagesBundleDiscountNote />
          </>
        )}
      </motion.div>

      <PackageDetailSheet
        serviceArea={activeDetailArea}
        pkg={detailPackage}
        shootType={detailShootType}
        onClose={handleCloseDetail}
      />
    </>
  );

  if (variant === "section") {
    return (
      <section
        id="paket-olustur"
        className={sectionClass}
        aria-hidden={!visible}
      >
        {inner}
      </section>
    );
  }

  return (
    <main
      className={`bg-black pb-10 text-white ${
        isPackagesListPage ? PACKAGES_PAGE_MAIN_OFFSET_CLASS : "pt-24"
      }`}
    >
      {inner}
    </main>
  );
}
