export const DEFAULT_MAINTENANCE_MESSAGE =
  "Bekography yeni paketler ve hizmetleriyle yenileniyor.";

/**
 * Planlı bakım: Türkiye saatiyle 1 Ocak 2027 00:01'de kendiliğinden başlar ve
 * elle kaldırılana kadar sürer. Kaldırmak için değeri `null` yapıp yayınlayın.
 */
export const MAINTENANCE_STARTS_AT: string | null = "2027-01-01T00:01:00+03:00";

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
