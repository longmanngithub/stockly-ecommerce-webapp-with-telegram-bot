"use client";

import React from "react";

export function ProductThumb({
  sku,
  categoryName,
  imageUrl,
  size = "md",
}: {
  sku: string;
  categoryName?: string;
  imageUrl?: string;
  size?: "sm" | "md" | "lg";
}) {
  const dim =
    size === "sm"
      ? "w-9 h-9 rounded-[8px]"
      : size === "lg"
      ? "w-14 h-14 rounded-[12px]"
      : "w-11 h-11 rounded-[10px]";

  if (imageUrl && (/^https?:\/\//i.test(imageUrl) || imageUrl.startsWith("/api/uploads/") || imageUrl.startsWith("/products/"))) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={sku}
        loading="lazy"
        decoding="async"
        className={`${dim} object-cover border border-[var(--border)] bg-[var(--surface-raised)] shrink-0`}
      />
    );
  }

  const cat = (categoryName || sku).toLowerCase();
  let glyph: React.ReactNode;

  if (cat.includes("phone") || cat.includes("cmf")) {
    glyph = (
      <path
        d="M9.5 4.5h9a2 2 0 012 2v15a2 2 0 01-2 2h-9a2 2 0 01-2-2v-15a2 2 0 012-2z M14 10a2.5 2.5 0 100 5 2.5 2.5 0 000-5z M14 20h.01"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    );
  } else if (cat.includes("audio") || cat.includes("ear") || cat.includes("headphone")) {
    glyph = (
      <path
        d="M8.5 14v-2.5a5.5 5.5 0 0111 0V14 M6.5 14.5h3v5h-3a1.5 1.5 0 01-1.5-1.5v-2a1.5 1.5 0 011.5-1.5z M18.5 14.5h3a1.5 1.5 0 011.5 1.5v2a1.5 1.5 0 01-1.5 1.5h-3v-5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    );
  } else if (cat.includes("watch")) {
    glyph = (
      <path
        d="M11 4.5h6l.8 3.5H10.2L11 4.5z M10.2 20h7.6L17 23.5h-6l-.8-3.5z M14 8a6 6 0 100 12 6 6 0 000-12z M14 11.5v3l2 1.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    );
  } else if (cat.includes("accessor") || cat.includes("power") || cat.includes("cable")) {
    glyph = (
      <path
        d="M11 5v3 M17 5v3 M8.5 8h11v6.5a4.5 4.5 0 01-4.5 4.5h-2a4.5 4.5 0 01-4.5-4.5V8z M14 19v4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    );
  } else {
    glyph = (
      <path
        d="M7 10l7-4 7 4v8l-7 4-7-4v-8z M7 10l7 4 7-4 M14 14v8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    );
  }

  return (
    <div
      className={`${dim} border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-primary)] flex items-center justify-center shrink-0 dot-grid`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 28 28" className="w-6 h-6">
        {glyph}
      </svg>
    </div>
  );
}
