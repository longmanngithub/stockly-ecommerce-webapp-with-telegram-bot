"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import {
  PasswordStrengthField,
  isStrongPassword,
} from "@/components/ui/PasswordStrengthField";
import { api, parseApiError } from "@/lib/api";

function ForgotPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlToken = searchParams.get("token") ?? "";
  const urlEmail = searchParams.get("email") ?? "";

  const [step, setStep] = useState<"request" | "reset">(
    urlToken ? "reset" : "request"
  );
  const [email, setEmail] = useState(urlEmail);
  const [token, setToken] = useState(urlToken);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [requested, setRequested] = useState(false);
  const [done, setDone] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (urlToken) {
      setToken(urlToken);
      setStep("reset");
    }
    if (urlEmail) {
      setEmail(urlEmail);
    }
  }, [urlToken, urlEmail]);

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await api.requestPasswordReset(email.trim());
      setRequested(true);
      setNotice(
        res.message ||
          "If an account exists for that email, password recovery instructions have been sent."
      );
    } catch (err) {
      setError(parseApiError(err, "Unable to process recovery request"));
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!token.trim()) {
      setError("Recovery token is required.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Password confirmation does not match.");
      return;
    }

    if (!isStrongPassword(password, { email })) {
      setError(
        "New password must be 12–128 characters with uppercase, lowercase, number, and symbol, avoiding your email or common words."
      );
      return;
    }

    setLoading(true);
    try {
      const res = await api.resetPassword({
        email: email.trim(),
        token: token.trim(),
        password,
        password_confirmation: confirmPassword,
      });
      setDone(true);
      setNotice(
        res.message ||
          "Password updated cleanly. All prior sessions have been signed out."
      );
      setTimeout(() => {
        router.replace("/login");
      }, 2000);
    } catch (err) {
      setError(parseApiError(err, "Password reset failed"));
    } finally {
      setLoading(false);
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
                Account Recovery
              </div>
            </div>
          </Link>
          <Link
            href="/login"
            className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
          >
            Sign In →
          </Link>
        </div>

        <div className="nd-card p-6 space-y-5">
          <div>
            <div className="label-tech">Security Protocol</div>
            <h1 className="font-doto text-2xl font-bold text-[var(--text-display)] tracking-[-0.02em] mt-1">
              {step === "request" ? "Reset Your Password" : "Set New Password"}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {step === "request"
                ? "Enter your registered email address to receive a single-use recovery link valid for 30 minutes."
                : "Enter your recovery link token and choose a compliant 12+ character password."}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-[10px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="px-3.5 py-3 rounded-[10px] border border-[var(--success)]/40 bg-[var(--success)]/10 text-xs font-mono text-[var(--success)] flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div>{notice}</div>
                {requested && step === "request" && (
                  <p className="mt-1.5 text-[11px] opacity-85">
                    Check your inbox and click the Stockly reset link. No recovery
                    token is ever exposed in browser responses.
                  </p>
                )}
              </div>
            </div>
          )}

          {done ? (
            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)]">
                <ShieldCheck className="w-4 h-4 text-[var(--success)]" />
                Redirecting you to Sign In...
              </div>
              <Link
                href="/login"
                className="nd-btn-primary w-full h-11 inline-flex items-center justify-center gap-2"
              >
                Continue to Sign In
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : step === "request" ? (
            <form onSubmit={handleRequest} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                  Account Email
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

              <button
                type="submit"
                disabled={loading}
                className="nd-btn-primary w-full h-11 inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? "Dispatching Recovery Link..." : "Send Recovery Link"}
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="pt-2 flex items-center justify-between text-xs font-mono text-[var(--text-secondary)]">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setNotice("");
                    setStep("reset");
                  }}
                  className="hover:text-[var(--text-display)] underline-offset-4 hover:underline"
                >
                  Already have a token? Enter manually →
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                  Account Email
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
                  <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                    Recovery Token
                  </label>
                  {urlToken && (
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--success)]">
                      Loaded from link
                    </span>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="Paste token from recovery email"
                    className="h-11 w-full pl-10 pr-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-display)]"
                  />
                </div>
              </div>

              <PasswordStrengthField
                id="reset-password"
                label="New Password"
                confirmLabel="Confirm New Password"
                value={password}
                onChange={setPassword}
                confirmValue={confirmPassword}
                onConfirmChange={setConfirmPassword}
                emailContext={email}
                leftIcon={<Lock className="w-4 h-4" />}
              />

              <button
                type="submit"
                disabled={loading}
                className="nd-btn-primary w-full h-11 inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? "Updating Password..." : "Confirm Password Reset"}
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="pt-2 flex items-center justify-between text-xs font-mono text-[var(--text-secondary)]">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setNotice("");
                    setStep("request");
                  }}
                  className="hover:text-[var(--text-display)]"
                >
                  ← Request new link
                </button>
                <Link href="/login" className="hover:text-[var(--text-display)]">
                  Back to Sign In
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--black)] flex items-center justify-center p-6 text-xs font-mono text-[var(--text-secondary)]">
          Loading recovery portal...
        </div>
      }
    >
      <ForgotPasswordInner />
    </Suspense>
  );
}
