"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, type AuthUser } from "@/lib/api";

interface TelegramWebAppInstance {
  initData?: string;
  colorScheme?: "light" | "dark";
  ready?: () => void;
  expand?: () => void;
}

function getTelegramWebApp(): TelegramWebAppInstance | undefined {
  const w = window as unknown as {
    Telegram?: { WebApp?: TelegramWebAppInstance };
  };
  return w.Telegram?.WebApp;
}

export function TelegramWebAppBootstrap() {
  const pathname = usePathname();
  const router = useRouter();
  const [authenticating, setAuthenticating] = useState(false);
  const attemptedRef = useRef(false);

  useEffect(() => {
    if (attemptedRef.current) return;

    let stopped = false;
    let pollCount = 0;

    async function tryInitTelegramAuth() {
      const tg = getTelegramWebApp();
      if (!tg) return false;

      tg.ready?.();
      tg.expand?.();

      // Sync dark/light theme if the user hasn't stored an explicit override
      try {
        if (!localStorage.getItem("stockly-theme") && tg.colorScheme) {
          document.documentElement.setAttribute("data-theme", tg.colorScheme);
        }
      } catch {
        // ignore storage restrictions
      }

      const initData = (tg.initData || "").trim();
      if (!initData) {
        return true; // Inside script without initData (normal web browser)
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

        if (pathname === "/login") {
          const params = new URLSearchParams(window.location.search);
          const nextPath = params.get("next");
          const target =
            user.role === "customer"
              ? "/shop"
              : nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
              ? nextPath
              : "/";
          router.replace(target);
          router.refresh();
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
    };
  }, [pathname, router]);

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
