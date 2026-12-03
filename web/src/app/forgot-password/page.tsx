"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { api, parseApiError } from "@/lib/api";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<"request" | "reset">("request");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const res = await api.requestPasswordReset(email);
      if (res.dev_reset_token) {
        setToken(res.dev_reset_token);
        setNotice(`Dev reset token issued: ${res.dev_reset_token}`);
      } else {
        setNotice(res.message || "If the email matches an account, a reset token was sent.");
      }
      setStep("reset");
    } catch (err) {
      setError(parseApiError(err, "Unable to process password reset request"));
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api.resetPassword({ email, token, password });
      router.push("/login");
    } catch (err) {
      setError(parseApiError(err, "Reset failed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--black)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link href="/login" className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]">
            ← Back to Sign In
          </Link>
        </div>

        <div className="nd-card p-6 space-y-5">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Account Recovery
            </div>
            <h1 className="text-2xl font-medium text-[var(--text-display)] tracking-[-0.02em] mt-1">
              {step === "request" ? "Reset your password" : "Enter recovery token"}
            </h1>
          </div>

          {notice && (
            <div className="px-3.5 py-2.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-primary)] break-all">
              {notice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-[10px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]"
            >
              {error}
            </div>
          )}

          {step === "request" ? (
            <form onSubmit={handleRequest} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                  Account Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="nd-btn-primary w-full h-11 justify-center gap-2"
              >
                {loading ? "Sending..." : "Request Reset Token"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                  Recovery Token
                </label>
                <input
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="nd-btn-primary w-full h-11 justify-center gap-2"
              >
                {loading ? "Updating..." : "Update Password"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
