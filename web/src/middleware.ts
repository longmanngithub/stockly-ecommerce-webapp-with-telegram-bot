import { NextRequest, NextResponse } from "next/server";
import { decodeSession, isStaffRole, SESSION_COOKIE_NAME } from "@/lib/session";

const PUBLIC_PATHS = ["/login", "/register", "/forgot-password", "/invite", "/shop", "/products"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname === "/favicon.ico" ||
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))
  ) {
    return NextResponse.next();
  }

  const session = await decodeSession(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Customers who sign in are routed to /shop instead of staff console pages
  if (!isStaffRole(session.user.role)) {
    const url = req.nextUrl.clone();
    url.pathname = "/shop";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|products/|favicon.ico).*)"],
};
