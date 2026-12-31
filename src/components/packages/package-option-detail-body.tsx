import type { ReactNode } from "react";
import type {
  PackageDetailSection,
  PackageGalleryMedia,
} from "@/lib/package-seed-data";
import { PackageGalleryCarousel } from "@/components/packages/package-gallery-carousel";
import { PackageDetailSectionsList } from "@/components/packages/package-detail-sections-list";
import { PaymentTypePrice } from "@/components/packages/payment-type-price";
import { resolveFullDayStoryCoverageLabel } from "@/lib/full-day-story-coverage";

type PackageOptionDetailBodyProps = {
  serviceAreaTitle: string;
  packageTitle?: string | null;
  /** Paket seviyesi etiketler — gün boyu kapsam metni bunlardan üretilir. */
  packageTags?: string[];
  serviceAreaSlug?: string;
  shootTypeLabel: string;
  highlightTags?: string[];
  cashPrice: number;
  installmentPrice: number;
  detailSections: PackageDetailSection[];
  galleryMedia?: PackageGalleryMedia[];
  showGallery?: boolean;
  actions?: ReactNode;
  sectionsEmptyMessage?: string;
  scrollHint?: string;
  sectionsTagsOnly?: boolean;
};

export function PackageOptionDetailBody({
  serviceAreaTitle,
  packageTitle,
  packageTags,
  serviceAreaSlug,
  shootTypeLabel,
  highlightTags = [],
  cashPrice,
  installmentPrice,
  detailSections,
  galleryMedia = [],
  showGallery = true,
  actions,
  sectionsEmptyMessage,
  scrollHint = "Detaylar için aşağı kaydırın",
  sectionsTagsOnly = false,
}: PackageOptionDetailBodyProps) {
  const coverageLabel = resolveFullDayStoryCoverageLabel(
    serviceAreaTitle,
    packageTitle ?? "",
    packageTags,
    serviceAreaSlug,
  );
  const packageLine = coverageLabel || packageTitle;

  return (
    <>
      <header className="mb-4 sm:mb-5">
        <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {serviceAreaTitle}
        </h2>
        {packageLine ? (
          <p
            className={
              coverageLabel
                ? "mt-1 text-sm font-medium leading-snug text-zinc-300 sm:text-base"
                : "mt-0.5 text-xs font-medium uppercase tracking-[0.16em] text-zinc-500"
            }
          >
            {packageLine}
          </p>
        ) : null}
        <p className="mt-0.5 text-lg font-semibold leading-tight text-white/90 sm:text-xl">
          {shootTypeLabel}
        </p>
        {highlightTags.length > 0 ? (
          <div className="mt-1.5 flex flex-wrap gap-1.5 sm:gap-2">
            {highlightTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center justify-center rounded-full border border-white/80 px-2.5 py-1 text-[11px] font-medium leading-none text-white sm:px-3 sm:text-xs"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
      </header>

      {showGallery && galleryMedia.length > 0 ? (
        <PackageGalleryCarousel media={galleryMedia} variant="detail" />
      ) : null}

      <div data-pdf-block className="mt-3 flex items-start gap-6 sm:gap-8">
        <PaymentTypePrice type="pesin" price={cashPrice} />
        <PaymentTypePrice type="taksitli" price={installmentPrice} />
      </div>

      {actions ? <div className="mt-4 space-y-2 sm:mt-5">{actions}</div> : null}

      {scrollHint ? (
        <p className="mt-3 text-center text-[11px] text-zinc-500 sm:text-xs">
          {scrollHint}
        </p>
      ) : null}

      <PackageDetailSectionsList
        sections={detailSections}
        emptyMessage={sectionsEmptyMessage}
        tagsOnly={sectionsTagsOnly}
      />
    </>
  );
}
