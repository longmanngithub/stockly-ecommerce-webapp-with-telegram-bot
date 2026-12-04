"use client";

import React, { createContext, useContext } from "react";

const SkeletonContext = createContext<boolean>(false);

export function SkeletonProvider({
  loading,
  children,
}: {
  loading: boolean;
  children: React.ReactNode;
}) {
  return <SkeletonContext.Provider value={loading}>{children}</SkeletonContext.Provider>;
}

export function useSkeleton(): boolean {
  return useContext(SkeletonContext);
}

/**
 * Mirrors real data-driven rows 1:1 while loading: returns placeholder objects
 * so cards, tables, and lists render their actual responsive DOM structure cleanly.
 */
export function useSkeletonRows<T>(loading: boolean, items: T[], placeholders: T[]): T[] {
  if (loading && items.length === 0) {
    return placeholders;
  }
  return items;
}

export function SkeletonBox({
  children,
  className = "",
  loading: loadingProp,
}: {
  children: React.ReactNode;
  className?: string;
  loading?: boolean;
}) {
  const ctxLoading = useSkeleton();
  const loading = loadingProp ?? ctxLoading;

  return (
    <div
      data-skeleton-root={loading ? "true" : undefined}
      aria-busy={loading || undefined}
      className={className}
    >
      {children}
    </div>
  );
}

export function SkeletonText({
  children,
  className = "",
  loading: loadingProp,
}: {
  children: React.ReactNode;
  className?: string;
  loading?: boolean;
}) {
  const ctxLoading = useSkeleton();
  const loading = loadingProp ?? ctxLoading;

  return (
    <span
      data-skeleton-leaf={loading ? "true" : undefined}
      className={`${className} inline-block`}
    >
      {children}
    </span>
  );
}
