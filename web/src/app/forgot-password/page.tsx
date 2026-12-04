"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import {
  PasswordStrengthField,
  isStrongPassword,
} from "@/components/ui/PasswordStrengthField";
import { api, parseApiError } from "@/lib/api";

type TokenState = "none" | "checking" | "valid" | "invalid";

function ForgotPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlToken = searchParams.get("token")?.trim() ?? "";

  const [email, setEmail] = useState("");
  const [tokenState, setTokenState] = useState<TokenState>(
    urlToken ? "checking" : "none"
  );
  const [emailHint, setEmailHint] = useState("");
  const [tokenError, setTokenError] = useState("");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [requested, setRequested] = useState(false);
  const [done, setDone] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!urlToken) {
      setTokenState("none");
      setEmailHint("");
      setTokenError("");
      return;
    }

    let cancelled = false;
    setTokenState("checking");
    setError("");
    setNotice("");

    api
      .verifyResetToken(urlToken)
      .then((res) => {
        if (cancelled) return;
        setTokenState("valid");
        setEmailHint(res.email_hint || "");
      })
      .catch((err) => {
        if (cancelled) return;
        setTokenState("invalid");
        setTokenError(
          parseApiError(
            err,
            "This password reset link is invalid or has expired. Please request a new one."
          )
        );
      });

    return () => {
      cancelled = true;
    };
  }, [urlToken]);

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
          "If an account matches that email address, password reset instructions have been sent."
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

    if (!urlToken) {
      setTokenState("invalid");
      setTokenError("Missing recovery token. Please open the link from your email again.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Password confirmation does not match.");
      return;
    }

    if (!isStrongPassword(password)) {
      setError(
        "New password must be 12–128 characters with uppercase, lowercase, number, and symbol, avoiding common words."
      );
      return;
    }

    setLoading(true);
    try {
      const res = await api.resetPassword({
        token: urlToken,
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
      const msg = parseApiError(err, "Password reset failed");
      if (msg.toLowerCase().includes("invalid or has expired")) {
        setTokenState("invalid");
        setTokenError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  const isResetFlow = tokenState !== "none";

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
              {isResetFlow ? "Set New Password" : "Reset Your Password"}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {!isResetFlow
                ? "Enter your registered email address to receive a single-use recovery link valid for 30 minutes."
                : tokenState === "checking"
                ? "Verifying your single-use recovery link..."
                : tokenState === "valid"
                ? emailHint
                  ? `Recovery link verified for ${emailHint}. Choose a strong new password below.`
                  : "Recovery link verified. Choose a strong new password below."
                : "This recovery link can no longer be used."}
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
                {requested && !isResetFlow && (
                  <p className="mt-1.5 text-[11px] opacity-85">
                    Check your inbox and click the reset link inside the email to
                    set your new password.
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
          ) : tokenState === "checking" ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-xs font-mono text-[var(--text-secondary)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--text-display)]" />
              <span>Validating your recovery link...</span>
            </div>
          ) : tokenState === "invalid" ? (
            <div className="space-y-4">
              <div
                role="alert"
                className="px-3.5 py-3 rounded-[10px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)] flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{tokenError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTokenError("");
                  setError("");
                  setNotice("");
                  router.replace("/forgot-password");
                }}
                className="nd-btn-primary w-full h-11 inline-flex items-center justify-center gap-2"
              >
                Request New Reset Link
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : tokenState === "valid" ? (
            <form onSubmit={handleReset} className="space-y-4">
              {emailHint && (
                <div className="px-3.5 py-2 rounded-[10px] border border-[var(--success)]/35 bg-[var(--success)]/10 flex items-center justify-between text-xs font-mono text-[var(--success)]">
                  <span>Account</span>
                  <span>{emailHint}</span>
                </div>
              )}

              <PasswordStrengthField
                id="reset-password"
                label="New Password"
                confirmLabel="Confirm New Password"
                value={password}
                onChange={setPassword}
                confirmValue={confirmPassword}
                onConfirmChange={setConfirmPassword}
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
            </form>
          ) : (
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
