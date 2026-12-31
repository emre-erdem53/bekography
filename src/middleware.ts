import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  isMaintenanceBypassPath,
  isMaintenanceModeEnabled,
} from "@/lib/maintenance-mode";

export default auth((request) => {
  const { pathname } = request.nextUrl;

  if (
    isMaintenanceModeEnabled() &&
    !request.auth?.user &&
    !isMaintenanceBypassPath(pathname)
  ) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Sitemiz şu anda bakımda. Lütfen daha sonra tekrar deneyin." },
        { status: 503, headers: { "Retry-After": "3600" } },
      );
    }
    return NextResponse.rewrite(new URL("/maintenance", request.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf)$).*)",
  ],
};
