"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { api, isStaffUser, type AuthUser } from "@/lib/api";

interface TelegramSafeAreaInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface TelegramWebAppInstance {
  initData?: string;
  colorScheme?: "light" | "dark";
  platform?: string;
  isExpanded?: boolean;
  isFullscreen?: boolean;
  safeAreaInset?: TelegramSafeAreaInset;
  contentSafeAreaInset?: TelegramSafeAreaInset;
  ready?: () => void;
  expand?: () => void;
  disableVerticalSwipes?: () => void;
  requestFullscreen?: () => void;
  onEvent?: (eventType: string, handler: () => void) => void;
  offEvent?: (eventType: string, handler: () => void) => void;
}

function getTelegramWebApp(): TelegramWebAppInstance | undefined {
  const w = window as unknown as {
    Telegram?: { WebApp?: TelegramWebAppInstance };
  };
  return w.Telegram?.WebApp;
}

function syncTelegramSafeAreas(tg: TelegramWebAppInstance) {
  const rootStyle = document.documentElement.style;
  let safeTop = Math.max(0, Number(tg.safeAreaInset?.top ?? 0));
  let contentTop = Math.max(0, Number(tg.contentSafeAreaInset?.top ?? 0));
  const safeBottom = Math.max(0, Number(tg.safeAreaInset?.bottom ?? 0));
  const contentBottom = Math.max(0, Number(tg.contentSafeAreaInset?.bottom ?? 0));

  const isMobileClient = tg.platform === "ios" || tg.platform === "android";
  // Protective floor in Telegram fullscreen mode before the first safeAreaChanged callback arrives
  if (tg.isFullscreen && isMobileClient && safeTop === 0 && contentTop === 0) {
    safeTop = 48;
    contentTop = 46;
  }

  rootStyle.setProperty("--tg-safe-top", `${safeTop}px`);
  rootStyle.setProperty("--tg-content-safe-top", `${contentTop}px`);
  rootStyle.setProperty("--tg-safe-bottom", `${safeBottom}px`);
  rootStyle.setProperty("--tg-content-safe-bottom", `${contentBottom}px`);
}

export function TelegramWebAppBootstrap() {
  const pathname = usePathname();
  const [authenticating, setAuthenticating] = useState(false);
  const attemptedRef = useRef(false);

  useEffect(() => {
    let stopped = false;
    let pollCount = 0;
    let boundTg: TelegramWebAppInstance | undefined;
    let safeAreaHandler: (() => void) | undefined;

    async function tryInitTelegramAuth() {
      const tg = getTelegramWebApp();
      if (!tg) return false;

      const initData = (tg.initData || "").trim();
      // Only initialize inside genuine Telegram Mini App sessions (non-empty initData)
      if (!initData) {
        return true;
      }

      document.documentElement.setAttribute("data-tg-webapp", "true");
      try {
        tg.ready?.();
        tg.expand?.();
        tg.disableVerticalSwipes?.();
        tg.requestFullscreen?.();
      } catch {
        // Older Telegram clients ignore unsupported methods gracefully
      }

      syncTelegramSafeAreas(tg);
      if (!safeAreaHandler && tg.onEvent) {
        boundTg = tg;
        safeAreaHandler = () => syncTelegramSafeAreas(tg);
        tg.onEvent("safeAreaChanged", safeAreaHandler);
        tg.onEvent("contentSafeAreaChanged", safeAreaHandler);
        tg.onEvent("fullscreenChanged", safeAreaHandler);
        tg.onEvent("viewportChanged", safeAreaHandler);
      }

      try {
        const saved = localStorage.getItem("stockly-theme");
        if ((!saved || saved === "system") && tg.colorScheme) {
          document.documentElement.setAttribute("data-theme", tg.colorScheme);
        }
      } catch {
        // ignore storage restrictions
      }

      if (attemptedRef.current) {
        return true;
      }
      attemptedRef.current = true;
      setAuthenticating(true);
      try {
        let user: AuthUser | null = null;
        try {
          const me = await api.me();
          user = me.user;
        } catch {
          const res = await api.telegramWebAppLogin(initData);
          user = res.user;
        }

        if (stopped || !user) return true;

        window.dispatchEvent(new CustomEvent("stockly:tg-auth", { detail: user }));

        const staff = isStaffUser(user);
        if (pathname === "/login") {
          const params = new URLSearchParams(window.location.search);
          const nextPath = params.get("next");
          const target = !staff
            ? "/shop"
            : nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
            ? nextPath
            : "/";
          window.location.assign(target);
        } else if (pathname === "/" && !staff) {
          window.location.assign("/shop");
        }
      } catch {
        // Ignore silent failure so user can still manually log in if expired
      } finally {
        if (!stopped) setAuthenticating(false);
      }
      return true;
    }

    const timer = setInterval(async () => {
      pollCount += 1;
      const handled = await tryInitTelegramAuth();
      if (handled || pollCount >= 15) {
        clearInterval(timer);
      }
    }, 100);

    tryInitTelegramAuth().then((handled) => {
      if (handled) clearInterval(timer);
    });

    return () => {
      stopped = true;
      clearInterval(timer);
      if (boundTg && safeAreaHandler && boundTg.offEvent) {
        boundTg.offEvent("safeAreaChanged", safeAreaHandler);
        boundTg.offEvent("contentSafeAreaChanged", safeAreaHandler);
        boundTg.offEvent("fullscreenChanged", safeAreaHandler);
        boundTg.offEvent("viewportChanged", safeAreaHandler);
      }
    };
  }, [pathname]);

  if (!authenticating || pathname !== "/login") {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[999] bg-[var(--black)]/90 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="nd-card p-6 max-w-xs w-full text-center space-y-2">
        <div className="font-doto text-xl text-[var(--text-display)]">STOCKLY</div>
        <div className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
          Authenticating via Telegram...
        </div>
      </div>
    </div>
  );
}
