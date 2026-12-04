"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";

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
  const [rendered, setRendered] = useState(false);
  const [visible, setVisible] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (open) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        setRendered(true);
        raf2 = requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    }

    const raf = requestAnimationFrame(() => {
      setVisible(false);
    });
    closeTimerRef.current = setTimeout(() => {
      setRendered(false);
    }, 240);

    return () => {
      cancelAnimationFrame(raf);
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    acquireScrollLock();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      releaseScrollLock();
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!rendered || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`fixed inset-0 bg-black/55 touch-none transition-opacity duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          visible ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />

      <div
        className={`relative z-10 w-full ${widthClass} max-h-[90vh] md:max-h-full md:h-full bg-[var(--surface)] border-t md:border-t-0 md:border-l border-[var(--border-visible)] rounded-t-[16px] md:rounded-none flex flex-col transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          visible
            ? "translate-y-0 md:translate-x-0"
            : "translate-y-full md:translate-y-0 md:translate-x-full"
        }`}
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
            className="h-10 w-10 rounded-full border border-[var(--border-visible)] flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--surface-raised)] active:scale-95 transition-all duration-150 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          data-scroll-lock-allow="true"
          className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5"
        >
          {children}
        </div>

        {footer && (
          <div
            style={{ paddingBottom: "calc(1rem + var(--app-safe-bottom, 0px))" }}
            className="px-5 pt-4 border-t border-[var(--border)] bg-[var(--surface)] shrink-0"
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
