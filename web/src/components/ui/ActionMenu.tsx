"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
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
  const [vertical, setVertical] = useState<"down" | "up">("down");

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.label.toLowerCase().includes(q));
  }, [items, query]);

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
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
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
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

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
    if (rootRef.current && typeof window !== "undefined") {
      const rect = rootRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setVertical(spaceBelow < 220 && spaceAbove > spaceBelow ? "up" : "down");
    }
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

      {open && (
        <div
          role="menu"
          onKeyDown={handleKeyDown}
          className={`absolute right-0 z-40 min-w-[205px] rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface)] overflow-hidden ${
            vertical === "up"
              ? "bottom-full mb-1.5 anim-popover-up-in"
              : "top-full mt-1.5 anim-popover-in"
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

          <div className="py-1 max-h-60 overflow-y-auto">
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
        </div>
      )}
    </div>
  );
}
