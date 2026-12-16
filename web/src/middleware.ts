import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  checkEdgeRateLimit,
  decodeEdgeSession,
  hasConfiguredEdgeSecret,
  isSuperAdminEdgeUser,
  verifySameOriginMutation,
} from "@/lib/edgeSecurity";

function getClientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname === "/swagger" || pathname.startsWith("/swagger/")) {
    if (hasConfiguredEdgeSecret()) {
      const rawCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
      const session = await decodeEdgeSession(rawCookie);
      if (!session?.user) {
        const loginUrl = new URL("/login", req.url);
        loginUrl.searchParams.set("next", pathname);
        return NextResponse.redirect(loginUrl);
      }
      if (!isSuperAdminEdgeUser(session.user)) {
        return new NextResponse("403 Forbidden: Super Administrator access required.", {
          status: 403,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "private, no-store",
            "X-Robots-Tag": "noindex, nofollow",
          },
        });
      }
    } else if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { error: "session_secret_unconfigured" },
        { status: 503, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  if (pathname.startsWith("/api/openapi/")) {
    if (hasConfiguredEdgeSecret()) {
      const rawCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
      const session = await decodeEdgeSession(rawCookie);
      if (!session?.user) {
        return NextResponse.json(
          { error: "unauthenticated", message: "Authentication required." },
          { status: 401, headers: { "Cache-Control": "private, no-store" } }
        );
      }
      if (!isSuperAdminEdgeUser(session.user)) {
        return NextResponse.json(
          { error: "forbidden", message: "Super Administrator access required." },
          { status: 403, headers: { "Cache-Control": "private, no-store" } }
        );
      }
    } else if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { error: "session_secret_unconfigured" },
        { status: 503, headers: { "Cache-Control": "private, no-store" } }
      );
    }
  }

  if (pathname.startsWith("/api/")) {
    const csrf = verifySameOriginMutation({
      method: req.method,
      pathname,
      headers: req.headers,
    });
    if (!csrf.ok) {
      return NextResponse.json(
        { error: "csrf_origin_mismatch", message: "Cross-site mutation rejected." },
        { status: 403 }
      );
    }

    const rate = checkEdgeRateLimit(getClientKey(req), pathname, req.method);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "rate_limited", message: "Too many requests; please retry shortly." },
        {
          status: 429,
          headers: {
            "Retry-After": String(rate.retryAfterSec),
            "X-RateLimit-Limit": String(rate.limit),
            "X-RateLimit-Remaining": "0",
          },
        }
      );
    }

    const res = NextResponse.next();
    res.headers.set("X-RateLimit-Limit", String(rate.limit));
    res.headers.set("X-RateLimit-Remaining", String(rate.remaining));
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/swagger", "/swagger/:path*", "/api/:path*"],
};
