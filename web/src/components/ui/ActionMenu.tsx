"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, Search, X } from "lucide-react";

export interface ActionMenuItem {
  label: string;
  onSelect: () => void;
  tone?: "default" | "danger";
  disabled?: boolean;
}

export function ActionMenu({
  items,
  label = "Row actions",
  searchable = true,
}: {
  items: ActionMenuItem[];
  label?: string;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    vertical: "down" | "up";
  }>({ top: 0, left: 0, vertical: "down" });

  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.label.toLowerCase().includes(q));
  }, [items, query]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 220;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceBelow = vh - rect.bottom;
    const spaceAbove = rect.top;
    const vertical: "down" | "up" =
      spaceBelow < 230 && spaceAbove > spaceBelow ? "up" : "down";

    // Right-align to trigger button, clamped safely inside viewport edges
    let left = rect.right - menuWidth;
    if (left < 8) left = 8;
    if (left + menuWidth > vw - 8) left = Math.max(8, vw - menuWidth - 8);

    if (vertical === "up") {
      setCoords({
        vertical: "up",
        bottom: vh - rect.top + 6,
        left,
      });
    } else {
      setCoords({
        vertical: "down",
        top: rect.bottom + 6,
        left,
      });
    }
  }, []);

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    setQuery("");
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
    }
  };

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      const target = e.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
        setQuery("");
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        setQuery("");
        requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
      }
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", updatePosition, { passive: true });
    window.addEventListener("scroll", updatePosition, { passive: true, capture: true });
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open || !searchable) return;
    requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
  }, [open, searchable]);

  const toggleOpen = () => {
    if (open) {
      closeMenu();
      return;
    }
    updatePosition();
    setQuery("");
    setHighlightedIndex(0);
    setOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredItems.length === 0) return;
      setHighlightedIndex((prev) => (prev + 1) % filteredItems.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredItems.length === 0) return;
      setHighlightedIndex((prev) =>
        prev <= 0 ? filteredItems.length - 1 : prev - 1
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredItems[highlightedIndex];
      if (target && !target.disabled) {
        closeMenu();
        target.onSelect();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (query) {
        setQuery("");
        setHighlightedIndex(0);
      } else {
        closeMenu(true);
      }
    }
  };

  return (
    <div
      ref={rootRef}
      className="relative inline-flex"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggleOpen}
        className="h-9 w-9 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-primary)] hover:border-[var(--border-visible)] active:scale-95 flex items-center justify-center transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            data-scroll-lock-allow="true"
            onKeyDown={handleKeyDown}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              left: `${coords.left}px`,
              ...(coords.vertical === "up"
                ? { bottom: `${coords.bottom}px` }
                : { top: `${coords.top}px` }),
              width: "220px",
            }}
            className={`z-[80] rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface)] overflow-hidden ${
              coords.vertical === "up" ? "anim-popover-up-in" : "anim-popover-in"
            }`}
          >
            {searchable && (
              <div className="px-2.5 py-1.5 border-b border-[var(--border)] flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setHighlightedIndex(0);
                  }}
                  placeholder="Filter actions..."
                  aria-label={`Search ${label}`}
                  className="w-full min-w-0 bg-transparent text-xs font-mono text-[var(--text-display)] placeholder:text-[var(--text-disabled)] focus:outline-none"
                />
                {query.trim() && (
                  <button
                    type="button"
                    aria-label="Clear action search"
                    onClick={() => {
                      setQuery("");
                      setHighlightedIndex(0);
                      searchInputRef.current?.focus({ preventScroll: true });
                    }}
                    className="h-5 w-5 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            <div className="py-1 max-h-60 overflow-y-auto overscroll-contain">
              {filteredItems.length === 0 ? (
                <div className="px-3.5 py-2.5 text-[11px] font-mono text-[var(--text-secondary)]">
                  No matching actions
                </div>
              ) : (
                filteredItems.map((item, idx) => {
                  const highlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => {
                        closeMenu();
                        item.onSelect();
                      }}
                      className={`w-full min-h-[38px] px-3.5 py-2 text-left text-xs font-mono uppercase tracking-[0.06em] transition-colors duration-150 disabled:opacity-40 ${
                        item.tone === "danger"
                          ? highlighted
                            ? "text-[var(--accent)] bg-[var(--accent-subtle)]"
                            : "text-[var(--accent)] hover:bg-[var(--accent-subtle)]"
                          : highlighted
                          ? "text-[var(--text-display)] bg-[var(--surface-raised)]"
                          : "text-[var(--text-primary)] hover:bg-[var(--surface-raised)]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
