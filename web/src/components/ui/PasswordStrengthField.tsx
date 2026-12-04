"use client";

import React, { useMemo, useState } from "react";
import { Check, Eye, EyeOff, RefreshCw, ShieldCheck, X } from "lucide-react";

export interface PasswordRuleResult {
  key: string;
  label: string;
  passed: boolean;
}

const WEAK_SUBSTRINGS = [
  "password",
  "passw0rd",
  "qwerty",
  "123456",
  "654321",
  "admin123",
  "letmein",
  "welcome1",
  "changeme",
  "iloveyou",
];

export function evaluatePasswordStrength(
  password: string,
  context?: { email?: string; name?: string }
): {
  rules: PasswordRuleResult[];
  score: number;
  label: string;
  isValid: boolean;
} {
  const trimmedIssue = password.length > 0 && password.trim() !== password;
  const lower = password.toLowerCase();

  let contextIssue = false;
  if (context?.email) {
    const local = context.email.split("@")[0]?.toLowerCase() ?? "";
    if (local.length >= 3 && lower.includes(local)) {
      contextIssue = true;
    }
  }
  if (!contextIssue && context?.name) {
    const tokens = context.name
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 4);
    if (tokens.some((t) => lower.includes(t))) {
      contextIssue = true;
    }
  }

  const weakPatternIssue = WEAK_SUBSTRINGS.some((s) => lower.includes(s));

  const rules: PasswordRuleResult[] = [
    {
      key: "length",
      label: "12–128 characters",
      passed: password.length >= 12 && password.length <= 128 && !trimmedIssue,
    },
    {
      key: "upper",
      label: "Uppercase letter (A–Z)",
      passed: /[A-Z]/.test(password),
    },
    {
      key: "lower",
      label: "Lowercase letter (a–z)",
      passed: /[a-z]/.test(password),
    },
    {
      key: "digit",
      label: "Number (0–9)",
      passed: /\d/.test(password),
    },
    {
      key: "symbol",
      label: "Special character (!@#$%...)",
      passed: /[^A-Za-z0-9\s]/.test(password),
    },
  ];

  const basePassed = rules.filter((r) => r.passed).length;
  const noBadPatterns = password.length > 0 && !weakPatternIssue && !contextIssue;
  const isValid = basePassed === rules.length && noBadPatterns;

  let score = 0;
  if (password.length > 0) {
    if (basePassed >= 5 && password.length >= 16 && noBadPatterns) {
      score = 4;
    } else if (isValid) {
      score = 3;
    } else if (basePassed >= 3 && password.length >= 8) {
      score = 2;
    } else {
      score = 1;
    }
  }

  const labels = ["Empty", "Weak", "Fair", "Strong", "Very strong"];

  return {
    rules,
    score,
    label: weakPatternIssue || contextIssue ? "Avoid common or personal words" : labels[score],
    isValid,
  };
}

export function isStrongPassword(
  password: string,
  context?: { email?: string; name?: string }
): boolean {
  return evaluatePasswordStrength(password, context).isValid;
}

export function generateStrongPassword(length = 16): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%^&*-_=+?";
  const all = upper + lower + digits + symbols;

  const pick = (chars: string) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return chars[arr[0] % chars.length];
  };

  const out: string[] = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(symbols),
  ];

  while (out.length < length) {
    out.push(pick(all));
  }

  for (let i = out.length - 1; i > 0; i--) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const j = arr[0] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }

  return out.join("");
}

interface PasswordStrengthFieldProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  confirmValue?: string;
  onConfirmChange?: (value: string) => void;
  showConfirm?: boolean;
  confirmLabel?: string;
  placeholder?: string;
  confirmPlaceholder?: string;
  autoComplete?: string;
  required?: boolean;
  allowGenerate?: boolean;
  emailContext?: string;
  nameContext?: string;
  inputClassName?: string;
  leftIcon?: React.ReactNode;
}

export function PasswordStrengthField({
  id = "password",
  label = "Password",
  value,
  onChange,
  confirmValue = "",
  onConfirmChange,
  showConfirm = true,
  confirmLabel = "Confirm Password",
  placeholder = "Minimum 12 characters",
  confirmPlaceholder = "Re-enter password",
  autoComplete = "new-password",
  required = true,
  allowGenerate = false,
  emailContext,
  nameContext,
  inputClassName,
  leftIcon,
}: PasswordStrengthFieldProps) {
  const [showPwd, setShowPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);

  const strength = useMemo(
    () =>
      evaluatePasswordStrength(value, {
        email: emailContext,
        name: nameContext,
      }),
    [value, emailContext, nameContext]
  );

  const hasMismatch = showConfirm && confirmValue.length > 0 && value !== confirmValue;
  const isMatched = showConfirm && confirmValue.length > 0 && value === confirmValue;

  const baseInputClasses =
    inputClassName ??
    `h-11 w-full ${leftIcon ? "pl-10" : "pl-3.5"} pr-10 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm text-[var(--text-display)] placeholder:text-[var(--text-secondary)]/60 focus:border-[var(--text-display)] focus:outline-none transition-colors`;

  const handleGenerate = () => {
    const generated = generateStrongPassword(16);
    onChange(generated);
    if (showConfirm && onConfirmChange) {
      onConfirmChange(generated);
    }
    setShowPwd(true);
    setShowConfirmPwd(true);
  };

  const barColors = [
    "bg-[var(--border)]",
    "bg-[var(--accent)]",
    "bg-amber-500",
    "bg-[var(--success)]",
    "bg-[var(--success)]",
  ];

  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor={id}
            className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]"
          >
            {label}
          </label>
          {allowGenerate && (
            <button
              type="button"
              onClick={handleGenerate}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-visible)] px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-[var(--text-secondary)] hover:border-[var(--text-display)] hover:text-[var(--text-display)] transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
              Generate Strong
            </button>
          )}
        </div>
        <div className="relative">
          {leftIcon && (
            <span className="pointer-events-none absolute left-3.5 top-3.5 text-[var(--text-secondary)]">
              {leftIcon}
            </span>
          )}
          <input
            id={id}
            type={showPwd ? "text" : "password"}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            autoComplete={autoComplete}
            required={required}
            minLength={12}
            maxLength={128}
            className={baseInputClasses}
          />
          <button
            type="button"
            onClick={() => setShowPwd((v) => !v)}
            aria-label={showPwd ? "Hide password" : "Show password"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-display)] transition-colors"
          >
            {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {value.length > 0 && (
          <div className="mt-2.5 space-y-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)]/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-1 gap-1.5">
                {[1, 2, 3, 4].map((idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      strength.score >= idx ? barColors[strength.score] : "bg-[var(--border)]"
                    }`}
                  />
                ))}
              </div>
              <span
                className={`text-[10px] font-mono uppercase tracking-wider ${
                  strength.isValid
                    ? "text-[var(--success)] font-semibold"
                    : strength.score <= 1
                    ? "text-[var(--accent)]"
                    : "text-amber-500"
                }`}
              >
                {strength.label}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {strength.rules.map((rule) => (
                <div
                  key={rule.key}
                  className={`flex items-center gap-1.5 text-[11px] font-mono ${
                    rule.passed ? "text-[var(--success)]" : "text-[var(--text-secondary)]"
                  }`}
                >
                  {rule.passed ? (
                    <Check className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <X className="h-3.5 w-3.5 shrink-0 opacity-50" />
                  )}
                  <span>{rule.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {showConfirm && onConfirmChange && (
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor={`${id}-confirm`}
              className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]"
            >
              {confirmLabel}
            </label>
            {isMatched && (
              <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--success)]">
                <ShieldCheck className="h-3 w-3" />
                Matched
              </span>
            )}
          </div>
          <div className="relative">
            {leftIcon && (
              <span className="pointer-events-none absolute left-3.5 top-3.5 text-[var(--text-secondary)]">
                {leftIcon}
              </span>
            )}
            <input
              id={`${id}-confirm`}
              type={showConfirmPwd ? "text" : "password"}
              value={confirmValue}
              onChange={(e) => onConfirmChange(e.target.value)}
              placeholder={confirmPlaceholder}
              autoComplete={autoComplete}
              required={required}
              minLength={12}
              maxLength={128}
              className={`${baseInputClasses} ${
                hasMismatch ? "border-[var(--accent)] focus:border-[var(--accent)]" : ""
              }`}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPwd((v) => !v)}
              aria-label={showConfirmPwd ? "Hide confirm password" : "Show confirm password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-display)] transition-colors"
            >
              {showConfirmPwd ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          {hasMismatch && (
            <p className="mt-1 text-xs font-mono text-[var(--accent)]">
              Passwords do not match.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
