"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { api, parseApiError } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [countryCode, setCountryCode] = useState("USA");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api.register({ name, email, password, country_code: countryCode });
      router.push("/shop");
      router.refresh();
    } catch (err) {
      setError(parseApiError(err, "Unable to create account"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--black)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link href="/shop" className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-[var(--accent)] text-white flex items-center justify-center font-mono-tech font-bold">
              R
            </span>
            <span className="text-lg font-medium text-[var(--text-display)] tracking-[-0.02em]">
              Stockly
            </span>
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
            <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Customer Registration
            </div>
            <h1 className="text-2xl font-medium text-[var(--text-display)] tracking-[-0.02em] mt-1">
              Create your account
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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@example.com"
                className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                  Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                  Country
                </label>
                <input
                  type="text"
                  maxLength={3}
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                  className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono uppercase text-[var(--text-display)]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="nd-btn-primary w-full h-11 justify-center gap-2"
            >
              {loading ? "Creating account..." : "Create Account"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
