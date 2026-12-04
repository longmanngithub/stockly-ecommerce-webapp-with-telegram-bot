"use client";

import React from "react";
import { Inbox } from "lucide-react";

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className = "",
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-[var(--border-visible)] bg-[var(--surface)]/40 px-6 py-12 ${className}`}
    >
      <div className="w-10 h-10 rounded-full border border-[var(--border-visible)] bg-[var(--surface-raised)] flex items-center justify-center mb-3">
        <Icon className="w-4 h-4 text-[var(--text-secondary)]" />
      </div>
      <div className="font-mono text-xs uppercase tracking-[0.08em] text-[var(--text-display)]">
        {title}
      </div>
      {description && (
        <p className="mt-1.5 max-w-sm text-xs text-[var(--text-secondary)] leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
