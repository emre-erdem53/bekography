import { slugify } from "@/lib/constants";
import type {
  PackageData,
  ServiceAreaData,
  ShootTypeData,
} from "@/lib/package-types";

export const PACKAGE_LINK_PARAM = "paket";
export const SERVICE_AREA_LINK_PARAM = "alan";

/** Paylaşılabilir, okunabilir paket anahtarı: "dis-cekim-gold-fotograf-video". */
export function buildShootTypeLinkKey(
  serviceArea: Pick<ServiceAreaData, "slug">,
  pkg: Pick<PackageData, "slug">,
  shootType: Pick<ShootTypeData, "label">,
): string {
  return slugify(`${serviceArea.slug} ${pkg.slug} ${shootType.label}`);
}

export function buildShootTypePath(
  serviceArea: Pick<ServiceAreaData, "slug">,
  pkg: Pick<PackageData, "slug">,
  shootType: Pick<ShootTypeData, "label">,
): string {
  return `/paketler?${PACKAGE_LINK_PARAM}=${buildShootTypeLinkKey(serviceArea, pkg, shootType)}`;
}

export function findShootTypeByLinkKey(
  serviceAreas: ServiceAreaData[],
  key: string,
): {
  serviceArea: ServiceAreaData;
  package: PackageData;
  shootType: ShootTypeData;
} | null {
  for (const serviceArea of serviceAreas) {
    for (const pkg of serviceArea.packages) {
      for (const shootType of pkg.shootTypes) {
        if (
          shootType.id === key ||
          buildShootTypeLinkKey(serviceArea, pkg, shootType) === key
        ) {
          return { serviceArea, package: pkg, shootType };
        }
      }
    }
  }
  return null;
}
