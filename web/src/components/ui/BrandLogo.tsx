"use client";

import React from "react";

export function BrandLogo({
  alt = "Stockly Logo",
  className = "w-9 h-9 rounded-full object-contain shrink-0",
}: {
  alt?: string;
  className?: string;
}) {
  return (
    <span className="inline-flex items-center shrink-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/api/brand/light" alt={alt} className={`brand-logo-light ${className}`} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/api/brand/dark" alt={alt} className={`brand-logo-dark ${className}`} />
    </span>
  );
}
