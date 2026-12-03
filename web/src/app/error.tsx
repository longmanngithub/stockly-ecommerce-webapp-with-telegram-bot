"use client";

import React from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[var(--black)] text-[var(--text-primary)] flex items-center justify-center p-6">
      <div className="nd-card max-w-md w-full p-6 space-y-4">
        <span className="label-tech text-[var(--accent)]">SYSTEM ERROR</span>
        <h1 className="text-xl font-medium text-[var(--text-display)]">
          Something interrupted this view
        </h1>
        <p className="font-mono-tech text-xs text-[var(--text-secondary)]">
          {error.message || "Unexpected runtime exception"}
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          <button type="button" onClick={reset} className="nd-btn-primary">
            Retry View
          </button>
          <Link href="/" className="nd-btn-secondary">
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}
