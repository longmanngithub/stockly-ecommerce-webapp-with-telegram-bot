"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";

export function SlideDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  widthClass = "md:max-w-[520px]",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />

      <div
        className={`relative z-10 w-full ${widthClass} max-h-[90vh] md:max-h-full md:h-full bg-[var(--surface)] border-t md:border-t-0 md:border-l border-[var(--border-visible)] rounded-t-[20px] md:rounded-none flex flex-col shadow-2xl`}
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            {subtitle && (
              <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                {subtitle}
              </div>
            )}
            <h2 className="text-lg font-medium text-[var(--text-display)] tracking-[-0.02em] truncate">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="h-10 w-10 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--surface-raised)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">{children}</div>

        {footer && (
          <div className="px-5 py-4 border-t border-[var(--border)] bg-[var(--surface)] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
