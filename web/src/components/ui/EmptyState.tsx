"use client";

import React from "react";
import { Inbox } from "lucide-react";

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  compact = false,
  className = "",
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? "px-6 py-14 my-2" : "px-8 py-24 my-4"
      } ${className}`}
    >
      <div
        style={{ marginBottom: compact ? 22 : 30 }}
        className={`${
          compact ? "w-12 h-12" : "w-14 h-14"
        } rounded-full border border-[var(--border-visible)] bg-[var(--surface)] flex items-center justify-center shrink-0`}
      >
        <Icon className={`${compact ? "w-4 h-4" : "w-5 h-5"} text-[var(--text-secondary)]`} />
      </div>
      <div className="font-mono text-xs sm:text-[13px] font-semibold uppercase tracking-[0.10em] text-[var(--text-display)]">
        {title}
      </div>
      {description && (
        <p
          style={{ marginTop: 14 }}
          className="max-w-md text-[13px] sm:text-sm text-[var(--text-secondary)] leading-relaxed"
        >
          {description}
        </p>
      )}
      {action && (
        <div style={{ marginTop: compact ? 20 : 28 }}>
          {action}
        </div>
      )}
    </div>
  );
}
