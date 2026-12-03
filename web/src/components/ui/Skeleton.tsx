"use client";

import React, { createContext, useContext } from "react";

const SkeletonContext = createContext(false);

export function SkeletonProvider({
  loading,
  children,
}: {
  loading: boolean;
  children: React.ReactNode;
}) {
  return (
    <SkeletonContext.Provider value={loading}>
      <div aria-busy={loading} className="contents">
        {children}
      </div>
    </SkeletonContext.Provider>
  );
}

export function useSkeleton(): boolean {
  return useContext(SkeletonContext);
}

export function SkeletonText({
  children,
  className = "",
  as: Tag = "span",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "span" | "div" | "p" | "h1" | "h2";
}) {
  const loading = useSkeleton();
  return (
    <Tag
      data-skeleton={loading ? "true" : undefined}
      className={`${className} ${loading ? "inline-block" : ""}`}
    >
      {children}
    </Tag>
  );
}

export function SkeletonBox({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const loading = useSkeleton();
  return (
    <div
      data-skeleton={loading ? "true" : undefined}
      className={className}
    >
      {children}
    </div>
  );
}
