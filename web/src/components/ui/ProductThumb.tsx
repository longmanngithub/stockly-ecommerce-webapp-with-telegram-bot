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

  if (imageUrl && (/^https?:\/\//i.test(imageUrl) || imageUrl.startsWith("/api/uploads/"))) {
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

  if (cat.includes("hoodie") || cat.includes("cardigan")) {
    glyph = (
      <path
        d="M9 7l3-2h4l3 2 2 5-3 1v10H10V13l-3-1 2-5z M12 5a2 2 0 004 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    );
  } else if (cat.includes("jean") || cat.includes("trouser")) {
    glyph = (
      <path
        d="M10 5h8l1.2 18h-3.6L14 13l-1.6 10H8.8L10 5z M10 8.5h8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    );
  } else if (cat.includes("jacket") || cat.includes("coat")) {
    glyph = (
      <path
        d="M8.5 7l3-2h5l3 2 2 7-2.5 1V23h-10V15L6.5 14l2-7z M14 5v18"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    );
  } else if (cat.includes("t-shirt") || cat.includes("shirt") || cat.includes("knit")) {
    glyph = (
      <path
        d="M8 7l4-2a2.2 2.2 0 004 0l4 2 2.5 4.5-3.2 1.4-1.3-2.4V23h-8V10.5L8.7 12.9 5.5 11.5 8 7z"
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
