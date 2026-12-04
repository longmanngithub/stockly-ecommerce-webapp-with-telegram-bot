"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail, MessageSquare } from "lucide-react";
import { api, parseApiError, type AuthUser } from "@/lib/api";

const ENABLE_DEMO = process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN === "true";
const BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || "";

function redirectAfterLogin(user: AuthUser, nextPath: string | null): string {
  if (user.role === "customer") return "/shop";
  if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
    return nextPath;
  }
  return "/";
}

function LoginFormInner() {
  const router = useRouter();
  const params = useSearchParams();
  const nextPath = params.get("next");

  const [tab, setTab] = useState<"email" | "telegram">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [tgCode, setTgCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const widgetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tab !== "telegram" || !BOT_USERNAME || !widgetRef.current) return;
    const container = widgetRef.current;
    container.innerHTML = "";

    const w = window as unknown as {
      stocklyOnTelegramAuth?: (data: Record<string, unknown>) => void;
    };
    w.stocklyOnTelegramAuth = async (tgUser: Record<string, unknown>) => {
      setLoading(true);
      setError("");
      try {
        const res = await api.telegramWidgetLogin(tgUser);
        router.push(redirectAfterLogin(res.user, nextPath));
        router.refresh();
      } catch (err) {
        setError(parseApiError(err, "Telegram widget verification failed"));
      } finally {
        setLoading(false);
      }
    };

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", BOT_USERNAME.replace(/^@/, ""));
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "10");
    script.setAttribute("data-onauth", "stocklyOnTelegramAuth(user)");
    script.setAttribute("data-request-access", "write");
    container.appendChild(script);

    return () => {
      container.innerHTML = "";
    };
  }, [tab, nextPath, router]);

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await api.login({ email, password });
      router.push(redirectAfterLogin(res.user, nextPath));
      router.refresh();
    } catch (err) {
      setError(parseApiError(err, "Invalid email or password"));
    } finally {
      setLoading(false);
    }
  }

  async function handleTelegramCodeLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await api.verifyTelegramCode(tgCode.trim());
      router.push(redirectAfterLogin(res.user, nextPath));
      router.refresh();
    } catch (err) {
      setError(parseApiError(err, "Invalid or expired 6-digit Telegram code"));
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(kind: "superadmin" | "admin" | "customer") {
    setTab("email");
    if (kind === "superadmin") {
      setEmail("superadmin@stockly.io");
      setPassword("stockly-superadmin-2026");
    } else if (kind === "admin") {
      setEmail("admin@stockly.io");
      setPassword("stockly-admin-2026");
    } else {
      setEmail("elena@atelier.us");
      setPassword("stockly-customer-2026");
    }
  }

  return (
    <div className="min-h-screen bg-[var(--black)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/shop" className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-[var(--accent)] text-white flex items-center justify-center font-doto font-bold text-lg">
              R
            </span>
            <div>
              <div className="font-doto text-xl text-[var(--text-display)] tracking-[0.04em]">
                STOCKLY
              </div>
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Enterprise Retail OS
              </div>
            </div>
          </Link>
          <Link
            href="/shop"
            className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
          >
            Browse Shop →
          </Link>
        </div>

        <div className="nd-card p-6 space-y-5">
          <div>
            <div className="label-tech">Access Portal</div>
            <h1 className="font-doto text-2xl font-bold text-[var(--text-display)] tracking-[-0.02em] mt-1">
              Sign in to Stockly
            </h1>
          </div>

          <div
            role="tablist"
            className="grid grid-cols-2 p-1 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "email"}
              onClick={() => {
                setTab("email");
                setError("");
              }}
              className={`h-10 rounded-[8px] text-xs font-mono uppercase tracking-[0.06em] transition-colors ${
                tab === "email"
                  ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              }`}
            >
              Email & Password
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "telegram"}
              onClick={() => {
                setTab("telegram");
                setError("");
              }}
              className={`h-10 rounded-[8px] text-xs font-mono uppercase tracking-[0.06em] transition-colors ${
                tab === "telegram"
                  ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-display)]"
              }`}
            >
              Telegram Sign-In
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-[10px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]"
            >
              {error}
            </div>
          )}

          {tab === "email" ? (
            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                  Work or Customer Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="h-11 w-full pl-10 pr-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="h-11 w-full pl-10 pr-10 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="nd-btn-primary w-full h-11 justify-center gap-2"
              >
                {loading ? "Signing in..." : "Sign In"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              {BOT_USERNAME ? (
                <div className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] flex flex-col items-center gap-2 text-center">
                  <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                    Telegram Login Widget
                  </div>
                  <div ref={widgetRef} className="min-h-[40px] flex items-center justify-center" />
                </div>
              ) : (
                <div className="p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] text-xs text-[var(--text-secondary)] leading-relaxed">
                  Send <span className="font-mono text-[var(--text-display)]">/login</span> to the
                  Stockly Telegram Bot (or run <span className="font-mono text-[var(--text-display)]">/login</span>{" "}
                  from the Bot simulator) to receive a 6-digit single-use sign-in code valid for 5 minutes.
                </div>
              )}

              <form onSubmit={handleTelegramCodeLogin} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                    One-Time 6-Digit Telegram Code
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={tgCode}
                      onChange={(e) => setTgCode(e.target.value.replace(/[^0-9]/g, ""))}
                      placeholder="e.g. 482910"
                      className="h-11 w-full pl-10 pr-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono tracking-[0.2em] text-[var(--text-display)]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading || tgCode.length !== 6}
                  className="nd-btn-primary w-full h-11 justify-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  {loading ? "Verifying..." : "Verify Telegram Code"}
                </button>
              </form>
            </div>
          )}

          {ENABLE_DEMO && (
            <div className="pt-4 border-t border-[var(--border)] space-y-2.5">
              <div className="label-tech">Development Quick Fill</div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo("superadmin")}
                  className="nd-btn-secondary h-10 px-2 justify-center text-[10px] whitespace-nowrap"
                >
                  Super Admin
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo("admin")}
                  className="nd-btn-secondary h-10 px-2 justify-center text-[10px] whitespace-nowrap"
                >
                  Demo Admin
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo("customer")}
                  className="nd-btn-secondary h-10 px-2 justify-center text-[10px] whitespace-nowrap"
                >
                  Customer
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>New customer?</span>
            <Link
              href="/register"
              className="font-mono uppercase tracking-[0.06em] text-[var(--text-display)] hover:underline"
            >
              Create Account →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--black)]" />}>
      <LoginFormInner />
    </Suspense>
  );
}
