import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(req: NextRequest) {
  const isProtectedPath =
    req.nextUrl.pathname.startsWith("/admin") || req.nextUrl.pathname.startsWith("/sponsor");
  if (!isProtectedPath) return NextResponse.next();

  const refresh = req.cookies.get("refresh_token")?.value;
  if (refresh) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/admin/:path*", "/sponsor/:path*"] };
