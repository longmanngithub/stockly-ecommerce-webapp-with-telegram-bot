"use client";

import React from "react";

export default function RootGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-black text-white flex items-center justify-center p-6 font-mono">
        <div className="border border-neutral-800 rounded-2xl p-6 max-w-md w-full space-y-4">
          <div className="text-xs uppercase tracking-widest text-red-500">CRITICAL FAULT</div>
          <h1 className="text-lg font-medium">Stockly encountered an unhandled error</h1>
          <p className="text-xs text-neutral-400">{error.message}</p>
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
