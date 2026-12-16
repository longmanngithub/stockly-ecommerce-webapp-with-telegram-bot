"use client";

import React from "react";

const isProd = process.env.NODE_ENV === "production";

export default function RootGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const detail = isProd
    ? "A fatal runtime error interrupted rendering. Reload to re-establish your session."
    : error.message || "Unexpected runtime fault";

  return (
    <html lang="en">
      <body className="min-h-screen bg-black text-white flex items-center justify-center p-6 font-mono">
        <div className="border border-neutral-800 rounded-2xl p-6 max-w-md w-full space-y-4">
          <div className="text-xs uppercase tracking-widest text-red-500">CRITICAL FAULT</div>
          <h1 className="text-lg font-medium">Stockly encountered an unhandled error</h1>
          <p className="text-xs text-neutral-400">{detail}</p>
          {error.digest && (
            <div className="text-[11px] text-neutral-500">REF: {error.digest}</div>
          )}
          <button
            type="button"
            onClick={reset}
            className="px-5 py-2.5 rounded-full bg-white text-black text-xs uppercase tracking-wider"
          >
            Reload Application
          </button>
        </div>
      </body>
    </html>
  );
}
