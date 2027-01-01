export const DEFAULT_MAINTENANCE_MESSAGE =
  "Bekography yeni paketler ve hizmetleriyle yenileniyor.";

/**
 * Planlı bakımın başlangıcı, ör. "2027-01-01T00:01:00+03:00". Saat gelince
 * kendiliğinden başlar ve değer `null` yapılıp yayınlanana kadar sürer.
 */
export const MAINTENANCE_STARTS_AT: string | null = null;

function parseMaintenanceFlag(value: string | undefined) {
  const normalized = value?.trim().replace(/^["']|["']$/g, "").toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes";
}

/** Her istekte çağrılır; saat gelince yeniden yayına gerek kalmadan devreye girer. */
export function isMaintenanceModeEnabled(now: number = Date.now()) {
  if (parseMaintenanceFlag(process.env.MAINTENANCE_MODE)) return true;
  // Yerel geliştirme planlı bakımdan etkilenmez.
  if (process.env.NODE_ENV === "development") return false;
  return (
    MAINTENANCE_STARTS_AT !== null && now >= Date.parse(MAINTENANCE_STARTS_AT)
  );
}

export function getMaintenanceMessage() {
  const custom = process.env.MAINTENANCE_MESSAGE?.trim();
  return custom || DEFAULT_MAINTENANCE_MESSAGE;
}

/** Bakım modunda oturum gerektirmeden erişilebilen yollar. */
export function isMaintenanceBypassPath(pathname: string) {
  return (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/api/auth") ||
    pathname === "/robots.txt" ||
    pathname === "/maintenance"
  );
}
