"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Send,
} from "lucide-react";
import { api, parseApiError, type AuthUser } from "@/lib/api";

const ENABLE_DEMO = process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN === "true";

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

  // Unified Telegram Approval Login state
  const [tgToken, setTgToken] = useState<string | null>(null);
  const [tgDeepLink, setTgDeepLink] = useState<string | null>(null);
  const [tgStatus, setTgStatus] = useState<
    "idle" | "pending" | "approved" | "denied" | "expired"
  >("idle");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Poll Telegram Bot approval while waiting
  useEffect(() => {
    if (!tgToken || tgStatus !== "pending") return;
    let cancelled = false;

    const timer = setInterval(async () => {
      if (cancelled) return;
      try {
        const poll = await api.pollTelegramLoginRequest(tgToken);
        if (cancelled) return;
        if (poll.status === "approved") {
          setTgStatus("approved");
          clearInterval(timer);
          const session = await api.exchangeTelegramLoginRequest(tgToken);
          if (cancelled) return;
          router.push(redirectAfterLogin(session.user, nextPath));
          router.refresh();
        } else if (poll.status === "denied" || poll.status === "expired") {
          setTgStatus(poll.status);
          clearInterval(timer);
        }
      } catch {
        // Keep polling gracefully on transient error
      }
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tgToken, tgStatus, nextPath, router]);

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

  async function startTelegramApprovalLogin() {
    setLoading(true);
    setError("");
    try {
      const challenge = await api.createTelegramLoginRequest();
      setTgToken(challenge.token);
      setTgDeepLink(challenge.deep_link || null);
      setTgStatus("pending");

      if (challenge.deep_link) {
        window.open(challenge.deep_link, "_blank", "noopener,noreferrer");
      } else {
        setError(
          "Bot username is not configured on this server (NEXT_PUBLIC_TELEGRAM_BOT_USERNAME)."
        );
      }
    } catch (err) {
      setError(parseApiError(err, "Unable to initiate Telegram sign-in"));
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
              {tgStatus === "idle" && (
                <div className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] space-y-3 text-center">
                  <div className="text-xs text-[var(--text-primary)] leading-relaxed">
                    Open Telegram and tap <b>Approve Sign-In</b> inside the Stockly Bot. No domain widget errors or manual codes required.
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={startTelegramApprovalLogin}
                    className="nd-btn-primary w-full h-11 justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    {loading ? "Generating Request..." : "Sign in with Telegram"}
                  </button>
                </div>
              )}

              {tgStatus === "pending" && (
                <div className="p-5 rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface-raised)] space-y-4 text-center">
                  <div className="flex items-center justify-center gap-2 text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-display)]">
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                    <span>Waiting for Approval in Telegram...</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Tap <b>Start</b> in the Stockly Telegram Bot and choose <b>Approve Sign-In</b>. This page will sign you in automatically.
                  </p>
                  {tgDeepLink && (
                    <a
                      href={tgDeepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nd-btn-secondary w-full h-10 inline-flex items-center justify-center gap-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Telegram App
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setTgStatus("idle");
                      setTgToken(null);
                      setTgDeepLink(null);
                    }}
                    className="text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  >
                    Cancel request
                  </button>
                </div>
              )}

              {tgStatus === "approved" && (
                <div className="p-5 rounded-[12px] border border-[var(--success)]/40 bg-[var(--success)]/10 text-center space-y-2">
                  <CheckCircle2 className="w-6 h-6 text-[var(--success)] mx-auto" />
                  <div className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--success)]">
                    Approved! Redirecting to Stockly...
                  </div>
                </div>
              )}

              {(tgStatus === "denied" || tgStatus === "expired") && (
                <div className="p-4 rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] space-y-3 text-center">
                  <div className="text-xs font-mono text-[var(--accent)]">
                    {tgStatus === "denied"
                      ? "Sign-in request was denied in Telegram."
                      : "Sign-in request expired after 5 minutes."}
                  </div>
                  <button
                    type="button"
                    onClick={startTelegramApprovalLogin}
                    className="nd-btn-primary w-full h-10 justify-center gap-2"
                  >
                    Try Again with Telegram
                  </button>
                </div>
              )}
            </div>
          )}

          {ENABLE_DEMO && (
            <div className="pt-4 border-t border-[var(--border)] space-y-2">
              <div className="label-tech">Development Quick Fill</div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo("superadmin")}
                  className="h-9 px-2 rounded-full border border-[var(--border-visible)] text-[10px] font-mono uppercase hover:border-[var(--text-display)] text-[var(--text-primary)]"
                >
                  Super Admin
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo("admin")}
                  className="h-9 px-2 rounded-full border border-[var(--border-visible)] text-[10px] font-mono uppercase hover:border-[var(--text-display)] text-[var(--text-primary)]"
                >
                  Demo Admin
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo("customer")}
                  className="h-9 px-2 rounded-full border border-[var(--border-visible)] text-[10px] font-mono uppercase hover:border-[var(--text-display)] text-[var(--text-primary)]"
                >
                  Customer
                </button>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between text-xs font-mono">
            <span className="text-[var(--text-secondary)]">New customer?</span>
            <Link href="/register" className="text-[var(--text-display)] hover:text-[var(--accent)]">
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
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--black)] flex items-center justify-center text-xs font-mono text-[var(--text-secondary)]">
          Loading sign-in portal...
        </div>
      }
    >
      <LoginFormInner />
    </Suspense>
  );
}
