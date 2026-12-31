"use client";

import {
  formatCampaignBody,
  PACKAGES_CAMPAIGNS,
} from "@/lib/packages-campaigns";

/** Az sayıda kampanyada bant geniş ekranda boş kalmasın diye metin tekrarlanır. */
const REPEATS = [0, 1, 2, 3, 4, 5];

function TickerSegment({ duplicate = false }: { duplicate?: boolean }) {
  return (
    <span
      className="packages-ticker-segment packages-campaign-pulse inline-flex shrink-0 items-center whitespace-nowrap text-[11px] font-semibold tracking-wide sm:text-xs"
      aria-hidden={duplicate || undefined}
    >
      {REPEATS.flatMap((repeat) =>
        PACKAGES_CAMPAIGNS.map((campaign) => (
          <span
            key={`${repeat}-${campaign}`}
            aria-hidden={repeat > 0 || undefined}
            className="inline-flex items-center gap-10 pr-10 sm:gap-14 sm:pr-14 motion-reduce:[&[aria-hidden]]:hidden"
          >
            <span className="inline-flex items-center gap-2">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
                aria-hidden
              />
              {formatCampaignBody(campaign)}
            </span>
          </span>
        )),
      )}
    </span>
  );
}

/** Paketler sayfasında header çizgisinin hemen altında kayan kampanya bandı. */
export function PackagesCampaignTicker() {
  return (
    <div
      className="relative overflow-hidden border-b border-white/10 bg-black/95"
      aria-label="Kampanyalar"
    >
      <div className="packages-ticker-viewport py-2">
        <div className="packages-ticker-track">
          <TickerSegment />
          <TickerSegment duplicate />
        </div>
      </div>
    </div>
  );
}
