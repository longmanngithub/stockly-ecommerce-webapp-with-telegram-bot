"use client";

import React from "react";

export function ToggleSwitch({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label || "Toggle setting"}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`${label ? "w-full justify-between" : "justify-center"} flex items-center gap-3 py-1.5 text-left group disabled:opacity-55 disabled:cursor-not-allowed`}
    >
      {label && (
        <div className="min-w-0">
          <div className="text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-primary)]">
            {label}
          </div>
          {hint && (
            <div className="text-[11px] font-mono text-[var(--text-secondary)]">
              {hint}
            </div>
          )}
        </div>
      )}
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          checked
            ? "bg-[var(--surface-invert)] border-[var(--surface-invert)]"
            : "bg-[var(--surface-raised)] border-[var(--border-visible)]"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] my-auto ${
            checked
              ? "translate-x-5.5 bg-[var(--text-on-invert)]"
              : "translate-x-1 bg-[var(--text-secondary)]"
          }`}
        />
      </span>
    </button>
  );
}
