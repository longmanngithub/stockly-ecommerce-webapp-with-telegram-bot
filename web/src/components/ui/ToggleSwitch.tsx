"use client";

import React from "react";

export function ToggleSwitch({
  checked,
  indeterminate = false,
  onChange,
  label,
  hint,
  ariaLabel,
  size = "md",
  disabled = false,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  hint?: string;
  ariaLabel?: string;
  size?: "md" | "sm";
  disabled?: boolean;
}) {
  const isMixed = indeterminate && !checked;
  const trackDims = size === "sm" ? "h-5 w-9" : "h-6 w-11";
  const thumbDims =
    size === "sm"
      ? checked
        ? "h-3.5 w-3.5 translate-x-4.5"
        : "h-3.5 w-3.5 translate-x-0.5"
      : checked
      ? "h-4 w-4 translate-x-5.5"
      : "h-4 w-4 translate-x-1";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isMixed ? "mixed" : checked}
      aria-label={ariaLabel || label || "Toggle setting"}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={`${
        label ? "w-full justify-between" : "justify-center"
      } inline-flex items-center gap-3 py-1 text-left group disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-display)] rounded-full`}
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
        className={`relative inline-flex ${trackDims} shrink-0 items-center rounded-full border transition-colors duration-150 ease-[cubic-bezier(0.25,0.1,0.25,1)] ${
          checked
            ? "bg-[var(--surface-invert)] border-[var(--surface-invert)]"
            : isMixed
            ? "bg-[var(--surface-raised)] border-[var(--text-display)]"
            : "bg-[var(--surface-raised)] border-[var(--border-visible)]"
        }`}
      >
        {isMixed ? (
          <span
            aria-hidden="true"
            className="mx-auto block h-0.5 w-3 rounded-full bg-[var(--text-display)]"
          />
        ) : (
          <span
            aria-hidden="true"
            className={`inline-block rounded-full transition-transform duration-150 ease-[cubic-bezier(0.25,0.1,0.25,1)] ${thumbDims} ${
              checked ? "bg-[var(--text-on-invert)]" : "bg-[var(--text-secondary)]"
            }`}
          />
        )}
      </span>
    </button>
  );
}
