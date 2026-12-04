"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ShieldAlert, X } from "lucide-react";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "destructive",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "destructive" | "primary";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    acquireScrollLock();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onCancel();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      releaseScrollLock();
      document.removeEventListener("keydown", onKey);
    };
  }, [open, busy, onCancel]);

  if (!open || typeof document === "undefined") return null;

  const isDestructive = variant === "destructive";

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="nd-confirm-title"
      aria-describedby="nd-confirm-desc"
    >
      <div
        className="fixed inset-0 bg-black/65 touch-none anim-fade-in"
        onClick={() => !busy && onCancel()}
      />

      <div
        data-scroll-lock-allow="true"
        style={{ paddingBottom: "calc(1.25rem + var(--app-safe-bottom, 0px))" }}
        className="relative z-10 w-full sm:max-w-md rounded-t-[16px] sm:rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface)] p-5 sm:p-6 space-y-5 anim-modal-in overscroll-contain max-h-[85vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 ${
                isDestructive
                  ? "border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-[var(--accent)]"
                  : "border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)]"
              }`}
            >
              {isDestructive ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <div className="label-tech">
                {isDestructive ? "CONFIRM ACTION" : "VERIFY OPERATION"}
              </div>
              <h2
                id="nd-confirm-title"
                className="font-doto text-xl text-[var(--text-display)] mt-1 leading-tight"
              >
                {title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="h-9 w-9 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p id="nd-confirm-desc" className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {description}
        </p>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="nd-btn-secondary h-11 w-full text-xs"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={
              isDestructive
                ? "h-11 w-full rounded-full bg-[var(--accent)] text-white font-mono text-xs uppercase tracking-[0.06em] inline-flex items-center justify-center disabled:opacity-45 transition-opacity"
                : "nd-btn-primary h-11 w-full text-xs"
            }
          >
            {busy ? "PROCESSING..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
