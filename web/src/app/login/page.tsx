"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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
import { BrandLogo } from "@/components/ui/BrandLogo";
import { api, isStaffUser, parseApiError, type AuthUser } from "@/lib/api";

const ENABLE_DEMO = process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN === "true";

function redirectAfterLogin(user: AuthUser, nextPath: string | null): string {
  if (!isStaffUser(user)) return "/";
  if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
    return nextPath;
  }
  const perms = user.permissions || [];
  if (user.role === "super_admin" || perms.includes("reports.read")) return "/dashboard";
  if (perms.includes("inventory.read")) return "/inventory";
  if (perms.includes("purchasing.read") || perms.includes("suppliers.read")) return "/purchasing";
  if (perms.includes("crm.read")) return "/crm";
  if (perms.includes("orders.read")) return "/orders";
  return "/catalog";
}

function LoginFormInner() {
  const params = useSearchParams();
  const nextPath = params.get("next");
  const modeParam = params.get("mode");
  const isStorefrontLogin =
    modeParam === "customer" ||
    nextPath === "/" ||
    (nextPath ? nextPath.startsWith("/shop") : false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Unified Telegram Approval Login state (embedded directly below email/password form)
  const [tgToken, setTgToken] = useState<string | null>(null);
  const [tgDeepLink, setTgDeepLink] = useState<string | null>(null);
  const [tgStatus, setTgStatus] = useState<
    "idle" | "pending" | "approved" | "denied" | "expired"
  >("idle");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const unmountedRef = useRef(false);
  const exchangingRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const finalizeTelegramLogin = useCallback(
    async (token: string) => {
      if (exchangingRef.current) return;
      exchangingRef.current = true;
      try {
        const session = await api.exchangeTelegramLoginRequest(token);
        if (unmountedRef.current) return;
        setTgStatus("approved");
        const dest = redirectAfterLogin(session.user, nextPath);
        window.location.assign(dest);
      } catch (err) {
        exchangingRef.current = false;
        if (!unmountedRef.current) {
          setError(parseApiError(err, "Unable to complete Telegram sign-in"));
          setTgStatus("idle");
          setTgToken(null);
        }
      }
    },
    [nextPath]
  );

  // Poll Telegram Bot approval while waiting without cancelling on state transition
  useEffect(() => {
    if (!tgToken || tgStatus !== "pending") return;

    const timer = setInterval(async () => {
      if (exchangingRef.current || unmountedRef.current) return;
      try {
        const poll = await api.pollTelegramLoginRequest(tgToken);
        if (unmountedRef.current) return;
        if (poll.status === "approved") {
          clearInterval(timer);
          await finalizeTelegramLogin(tgToken);
        } else if (poll.status === "denied" || poll.status === "expired") {
          clearInterval(timer);
          setTgStatus(poll.status);
        }
      } catch {
        // Keep polling gracefully on transient error
      }
    }, 1500);

    return () => clearInterval(timer);
  }, [tgToken, tgStatus, finalizeTelegramLogin]);

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await api.login({ email, password });
      window.location.assign(redirectAfterLogin(res.user, nextPath));
    } catch (err) {
      setError(parseApiError(err, "Invalid email or password"));
    } finally {
      setLoading(false);
    }
  }

  async function startTelegramApprovalLogin() {
    setLoading(true);
    setError("");
    exchangingRef.current = false;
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

  const DEMO_ACCOUNTS = [
    { key: "superadmin", label: "Super Admin", email: "superadmin@stockly.io", pass: "stockly-superadmin-2026" },
    { key: "admin", label: "Ops Admin", email: "admin@stockly.io", pass: "stockly-admin-2026" },
    { key: "salesmgr", label: "Sales Mgr", email: "sales.manager@stockly.io", pass: "stockly-salesmgr-2026" },
    { key: "salesrep", label: "Sales Rep", email: "sales.rep@stockly.io", pass: "stockly-salesrep-2026" },
    { key: "whmgr", label: "Warehouse Mgr", email: "warehouse.manager@stockly.io", pass: "stockly-whmgr-2026" },
    { key: "whclerk", label: "Warehouse Clerk", email: "warehouse.clerk@stockly.io", pass: "stockly-whclerk-2026" },
    { key: "procure", label: "Procurement", email: "procurement@stockly.io", pass: "stockly-procure-2026" },
    { key: "auditor", label: "Auditor", email: "auditor@stockly.io", pass: "stockly-auditor-2026" },
    { key: "elena", label: "Customer (Elena)", email: "elena@atelier.us", pass: "stockly-customer-2026" },
    { key: "kenji", label: "Customer (Kenji)", email: "kenji@tokyo-studio.jp", pass: "stockly-customer-2026" },
  ] as const;

  function fillDemo(emailVal: string, passwordVal: string) {
    setEmail(emailVal);
    setPassword(passwordVal);
  }

  return (
    <div
      style={{
        paddingTop: "calc(var(--app-safe-top, 0px) + 16px)",
        paddingBottom: "calc(var(--app-safe-bottom, 0px) + 16px)",
      }}
      className="min-h-screen bg-[var(--black)] flex items-center justify-center p-4 sm:p-6"
    >
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <BrandLogo className="w-10 h-10 rounded-full object-contain shrink-0" />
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
            href="/"
            className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
          >
            Browse Shop →
          </Link>
        </div>

        <div className="nd-card p-6 space-y-5">
          <div>
            <div className="label-tech">
              {isStorefrontLogin ? "Customer Portal" : "Access Portal"}
            </div>
            <h1 className="font-doto text-2xl font-bold text-[var(--text-display)] tracking-[-0.02em] mt-1">
              {isStorefrontLogin ? "Customer Sign In" : "Sign in to Stockly"}
            </h1>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-[10px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]"
            >
              {error}
            </div>
          )}

          {/* Unified Email & Password Form */}
          <form onSubmit={handleEmailLogin} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                {isStorefrontLogin ? "Customer Email" : "Staff Email"}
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

          {/* Divider */}
          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-[var(--border)]" />
            <span className="px-3 text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--text-disabled)]">
              OR
            </span>
            <div className="flex-grow border-t border-[var(--border)]" />
          </div>

          {/* Merged Telegram Approval Sign-In */}
          <div className="space-y-3">
            {tgStatus === "idle" && (
              <button
                type="button"
                disabled={loading}
                onClick={startTelegramApprovalLogin}
                className="nd-btn-secondary w-full h-11 justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                {loading ? "Generating Request..." : "Sign in with Telegram"}
              </button>
            )}

            {tgStatus === "pending" && (
              <div className="pt-4 border-t border-[var(--border)] space-y-3 text-center">
                <div className="flex items-center justify-center gap-2 text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-display)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  <span>Waiting for Approval in Telegram...</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Open Telegram, tap <b>Start</b> in the Stockly Bot, and choose <b>Approve Sign-In</b>.
                </p>
                <div className="flex flex-wrap gap-2 justify-center">
                  {tgDeepLink && (
                    <a
                      href={tgDeepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nd-btn-secondary h-9 min-h-[36px] px-4 inline-flex items-center justify-center gap-1.5 text-[11px]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Telegram
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setTgStatus("idle");
                      setTgToken(null);
                      setTgDeepLink(null);
                      exchangingRef.current = false;
                    }}
                    className="h-9 px-3 rounded-full border border-[var(--border)] text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-display)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {tgStatus === "approved" && (
              <div className="p-4 rounded-[12px] border border-[var(--success)]/40 bg-[var(--success)]/10 text-center space-y-1.5">
                <CheckCircle2 className="w-5 h-5 text-[var(--success)] mx-auto" />
                <div className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--success)]">
                  Approved — Redirecting...
                </div>
              </div>
            )}

            {(tgStatus === "denied" || tgStatus === "expired") && (
              <div className="p-4 rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] space-y-2.5 text-center">
                <div className="text-xs font-mono text-[var(--accent)]">
                  {tgStatus === "denied"
                    ? "Sign-in request was denied in Telegram."
                    : "Sign-in request expired after 5 minutes."}
                </div>
                <button
                  type="button"
                  onClick={startTelegramApprovalLogin}
                  className="nd-btn-primary w-full h-10 justify-center gap-2 text-xs"
                >
                  Try Again with Telegram
                </button>
              </div>
            )}
          </div>

          {ENABLE_DEMO && (
            <div className="pt-4 border-t border-[var(--border)] space-y-2">
              <div className="label-tech">Development Quick Fill</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.key}
                    type="button"
                    onClick={() => fillDemo(acct.email, acct.pass)}
                    className="h-9 px-2 rounded-full border border-[var(--border-visible)] text-[10px] font-mono uppercase hover:border-[var(--text-display)] text-[var(--text-primary)] truncate"
                    title={`${acct.label} (${acct.email})`}
                  >
                    {acct.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isStorefrontLogin && (
            <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between text-xs font-mono">
              <span className="text-[var(--text-secondary)]">New customer?</span>
              <Link href="/register" className="text-[var(--text-display)] hover:text-[var(--accent)]">
                Create Customer Account →
              </Link>
            </div>
          )}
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
