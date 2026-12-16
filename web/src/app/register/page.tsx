"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe, Lock, Mail, User } from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import {
  PasswordStrengthField,
  isStrongPassword,
} from "@/components/ui/PasswordStrengthField";
import { api, parseApiError } from "@/lib/api";

const COUNTRIES = [
  { code: "US", label: "United States" },
  { code: "UK", label: "United Kingdom" },
  { code: "CA", label: "Canada" },
  { code: "SG", label: "Singapore" },
  { code: "JP", label: "Japan" },
  { code: "AU", label: "Australia" },
  { code: "DE", label: "Germany" },
  { code: "FR", label: "France" },
];

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("US");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Password confirmation does not match.");
      return;
    }

    if (!isStrongPassword(password, { email, name })) {
      setError(
        "Password must be 12–128 characters with uppercase, lowercase, number, and symbol, and cannot contain your name, email, or common words."
      );
      return;
    }

    setLoading(true);
    try {
      const res = await api.register({
        name: name.trim(),
        email: email.trim(),
        password,
        password_confirmation: confirmPassword,
        country_code: country,
      });
      router.replace(res.user.role === "customer" ? "/" : "/dashboard");
    } catch (err) {
      setError(parseApiError(err, "Registration failed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--black)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <BrandLogo className="w-10 h-10 rounded-full object-contain shrink-0" />
            <div>
              <div className="font-doto text-xl text-[var(--text-display)] tracking-[0.04em]">
                STOCKLY
              </div>
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                Customer Storefront
              </div>
            </div>
          </Link>
          <Link
            href="/login?next=/"
            className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-display)]"
          >
            Sign In →
          </Link>
        </div>

        <div className="nd-card p-6 space-y-5">
          <div>
            <div className="label-tech">Customer Portal · Customers Only</div>
            <h1 className="font-doto text-2xl font-bold text-[var(--text-display)] tracking-[-0.02em] mt-1">
              Create Customer Account
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
              For storefront shoppers only. Employee onboarding to Stockly operations requires an administrator invitation.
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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Elena Vance"
                  className="h-11 w-full pl-10 pr-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="elena@atelier.us"
                  className="h-11 w-full pl-10 pr-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Country / Region
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-3.5" />
                <select
                  aria-label="Country / Region"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="h-11 w-full pl-10 pr-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-display)]"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <PasswordStrengthField
              id="register-password"
              value={password}
              onChange={setPassword}
              confirmValue={confirmPassword}
              onConfirmChange={setConfirmPassword}
              emailContext={email}
              nameContext={name}
              leftIcon={<Lock className="w-4 h-4" />}
            />

            <button
              type="submit"
              disabled={loading}
              className="nd-btn-primary w-full h-11 inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {loading ? "Creating Account..." : "Create Account"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between text-xs font-mono text-[var(--text-secondary)]">
            <span>Already registered?</span>
            <Link
              href="/login?next=/"
              className="text-[var(--text-display)] hover:underline"
            >
              Sign in instead →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
