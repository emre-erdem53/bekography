import type { ScheduleType } from "@/lib/package-types";

export const SECOND_PACKAGE_DISCOUNT_RATE = 0.1;

export const SECOND_PACKAGE_DISCOUNT_NOTE =
  "Dış Çekim veya Salon Paketlerine eklenen her pakete %10 indirim (indirim, fiyatı düşük olan pakete uygulanır)";

const OUTDOOR_AREA_SLUGS = new Set(["dis-cekim"]);
const WEDDING_VENUE_AREA_SLUGS = new Set(["dugun-salon", "dugun"]);

const COMPANION_AREA_SLUGS = new Set(["gelin-cikisi", "kuafor"]);

export type CartDiscountItem = {
  cashPrice: number;
  installmentPrice: number;
  scheduleType?: ScheduleType;
  areaSlug: string;
  isCompanionOnly?: boolean;
};

export type CartItemEffectivePrices = {
  cashPrice: number;
  installmentPrice: number;
  discountApplied: boolean;
};

function resolveIsCompanionOnly(
  areaSlug: string,
  explicit?: boolean,
): boolean {
  if (explicit !== undefined) return explicit;
  return COMPANION_AREA_SLUGS.has(areaSlug);
}

export function isSecondPackageDiscountAnchor(item: CartDiscountItem): boolean {
  if (resolveIsCompanionOnly(item.areaSlug, item.isCompanionOnly)) return false;
  if (item.scheduleType === "outdoor") return true;
  return (
    OUTDOOR_AREA_SLUGS.has(item.areaSlug) ||
    WEDDING_VENUE_AREA_SLUGS.has(item.areaSlug)
  );
}

/**
 * Sepette en az bir dış çekim/düğün salonu paketi varsa en pahalı paket tam
 * fiyat kalır, diğer (daha ucuz) tüm paketlere %10 indirim uygulanır.
 */
export function getBundleFullPriceIndex(items: CartDiscountItem[]): number {
  if (items.length < 2) return -1;
  if (!items.some(isSecondPackageDiscountAnchor)) return -1;
  let fullIndex = 0;
  items.forEach((item, index) => {
    if (item.cashPrice > items[fullIndex].cashPrice) fullIndex = index;
  });
  return fullIndex;
}

export function isAdditionalPackageBundleDiscountEligible(
  index: number,
  items: CartDiscountItem[],
): boolean {
  if (index < 0) return false;
  const fullIndex = getBundleFullPriceIndex(items);
  return fullIndex !== -1 && index !== fullIndex;
}

export function applySecondPackageDiscount(price: number): number {
  return Math.round(price * (1 - SECOND_PACKAGE_DISCOUNT_RATE));
}

export function getCartItemEffectivePrices(
  item: CartDiscountItem,
  index: number,
  items: CartDiscountItem[],
): CartItemEffectivePrices {
  if (!isAdditionalPackageBundleDiscountEligible(index, items)) {
    return {
      cashPrice: item.cashPrice,
      installmentPrice: item.installmentPrice,
      discountApplied: false,
    };
  }

  return {
    cashPrice: applySecondPackageDiscount(item.cashPrice),
    installmentPrice: applySecondPackageDiscount(item.installmentPrice),
    discountApplied: true,
  };
}

export function getCartTotalsWithDiscount(items: CartDiscountItem[]) {
  let cash = 0;
  let installment = 0;
  let discountAppliedCount = 0;

  items.forEach((item, index) => {
    const effective = getCartItemEffectivePrices(item, index, items);
    cash += effective.cashPrice;
    installment += effective.installmentPrice;
    if (effective.discountApplied) discountAppliedCount += 1;
  });

  const fullCash = items.reduce((sum, item) => sum + item.cashPrice, 0);
  const fullInstallment = items.reduce(
    (sum, item) => sum + item.installmentPrice,
    0,
  );

  return {
    cash,
    installment,
    fullCash,
    fullInstallment,
    cashDiscount: fullCash - cash,
    installmentDiscount: fullInstallment - installment,
    discountAppliedCount,
  };
}

export function resolveRequestUnitPrice(
  basePrice: number,
  itemIndex: number,
  discountItems: CartDiscountItem[],
): number {
  return isAdditionalPackageBundleDiscountEligible(itemIndex, discountItems)
    ? applySecondPackageDiscount(basePrice)
    : basePrice;
}
