"use client";

import { useEffect, useRef } from "react";
import "swagger-ui-dist/swagger-ui.css";
import "./swagger-theme.css";

interface SwaggerViewerProps {
  url: string;
  isDark?: boolean;
}

export function SwaggerViewer({ url, isDark = false }: SwaggerViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const node = containerRef.current;
    if (!node) return;

    node.innerHTML = "";

    void import("swagger-ui-dist/swagger-ui-es-bundle").then((mod) => {
      if (!active || !containerRef.current) return;
      const SwaggerUIBundle = mod.default;
      SwaggerUIBundle({
        url,
        domNode: containerRef.current,
        deepLinking: false,
        persistAuthorization: true,
        tryItOutEnabled: true,
        displayRequestDuration: true,
        filter: true,
        requestInterceptor: (req: Record<string, unknown>) => ({
          ...req,
          credentials: "include",
        }),
      });
    });

    return () => {
      active = false;
      if (node) {
        node.innerHTML = "";
      }
    };
  }, [url]);

  return (
    <div
      style={{ colorScheme: isDark ? "dark" : "light" }}
      className={`stockly-swagger rounded-[14px] border border-[var(--border-visible)] p-4 sm:p-6 overflow-x-auto transition-colors duration-200 ${
        isDark ? "bg-[var(--black)] text-[var(--text-primary)]" : "bg-white text-neutral-900"
      }`}
    >
      <div ref={containerRef} />
    </div>
  );
}
