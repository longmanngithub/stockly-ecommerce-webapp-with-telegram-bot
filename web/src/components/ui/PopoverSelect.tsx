"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";

export interface PopoverSelectOption {
  value: string;
  label: string;
  hint?: string;
}

export function PopoverSelect({
  value,
  onChange,
  options,
  placeholder = "Select option",
  ariaLabel,
  className = "",
  disabled = false,
  searchable = true,
  searchPlaceholder = "Search options...",
}: {
  value: string;
  onChange: (value: string) => void;
  options: PopoverSelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [coords, setCoords] = useState<{
    vertical: "down" | "up";
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
  }>({ vertical: "down", top: 0, left: 0, minWidth: 220 });

  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listId = useId();
  const selected = options.find((opt) => opt.value === value);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.hint && opt.hint.toLowerCase().includes(q)) ||
        opt.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minWidth = Math.min(Math.max(rect.width, 220), Math.min(340, vw - 16));
    const spaceBelow = vh - rect.bottom;
    const spaceAbove = rect.top;
    const vertical: "down" | "up" =
      spaceBelow < 260 && spaceAbove > spaceBelow ? "up" : "down";

    let left = rect.left;
    if (left + minWidth > vw - 8) {
      left = Math.max(8, rect.right - minWidth);
    }
    if (left < 8) left = 8;

    if (vertical === "up") {
      setCoords({
        vertical: "up",
        bottom: vh - rect.top + 6,
        left,
        minWidth,
      });
    } else {
      setCoords({
        vertical: "down",
        top: rect.bottom + 6,
        left,
        minWidth,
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
    if (!open) return;
    if (searchable) {
      requestAnimationFrame(() => {
        searchInputRef.current?.focus({ preventScroll: true });
      });
    }
  }, [open, searchable]);

  useEffect(() => {
    if (!open) return;
    const btn = optionRefs.current[highlightedIndex];
    if (btn) {
      btn.scrollIntoView({ block: "nearest" });
    }
  }, [highlightedIndex, open]);

  const toggleOpen = () => {
    if (disabled) return;
    if (open) {
      closeMenu();
      return;
    }

    updatePosition();
    const selectedIdx = options.findIndex((o) => o.value === value);
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
    setQuery("");
    setOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) =>
        prev <= 0 ? filteredOptions.length - 1 : prev - 1
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target) {
        onChange(target.value);
        closeMenu(true);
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

  const animClass =
    coords.vertical === "up" ? "anim-popover-up-in" : "anim-popover-in";

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel || placeholder}
        onClick={toggleOpen}
        className="h-11 w-full px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-[var(--text-display)] text-sm flex items-center justify-between gap-2 text-left hover:border-[var(--text-primary)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-display)] transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] disabled:opacity-50"
      >
        <span className="truncate whitespace-nowrap">
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            data-scroll-lock-allow="true"
            onKeyDown={handleKeyDown}
            onClick={(e) => {
              e.stopPropagation();
              if ((e.target as HTMLElement).tagName !== "INPUT") {
                e.preventDefault();
              }
            }}
            style={{
              position: "fixed",
              left: `${coords.left}px`,
              minWidth: `${coords.minWidth}px`,
              maxWidth: "min(340px, calc(100vw - 16px))",
              ...(coords.vertical === "up"
                ? { bottom: `${coords.bottom}px` }
                : { top: `${coords.top}px` }),
            }}
            className={`z-[85] ${animClass} rounded-[12px] border border-[var(--border-visible)] bg-[var(--surface)] overflow-hidden`}
          >
            {searchable && (
              <div className="px-2.5 py-2 border-b border-[var(--border)] flex items-center gap-2 bg-[var(--surface)]">
                <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setHighlightedIndex(0);
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  placeholder={searchPlaceholder}
                  aria-label={`Filter ${ariaLabel || placeholder}`}
                  className="w-full min-w-0 bg-transparent text-xs text-[var(--text-display)] placeholder:text-[var(--text-disabled)] focus:outline-none"
                />
                {query.trim() && (
                  <>
                    <span className="text-[10px] font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
                      {filteredOptions.length}/{options.length}
                    </span>
                    <button
                      type="button"
                      aria-label="Clear option search"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setQuery("");
                        setHighlightedIndex(0);
                        searchInputRef.current?.focus({ preventScroll: true });
                      }}
                      className="h-5 w-5 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-display)] hover:bg-[var(--surface-raised)] shrink-0 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="max-h-60 overflow-y-auto overscroll-contain py-1">
              {filteredOptions.length === 0 ? (
                <div className="px-3.5 py-3 text-xs font-mono text-[var(--text-secondary)] flex items-center justify-between gap-3">
                  <span className="truncate">
                    {query.trim()
                      ? `No matches for "${query.trim()}"`
                      : "No options available"}
                  </span>
                  {query.trim() && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setQuery("");
                        setHighlightedIndex(0);
                        searchInputRef.current?.focus({ preventScroll: true });
                      }}
                      className="text-[10px] uppercase tracking-[0.06em] text-[var(--accent)] hover:underline shrink-0"
                    >
                      Clear
                    </button>
                  )}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const active = opt.value === value;
                  const highlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={opt.value}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onChange(opt.value);
                        closeMenu(true);
                      }}
                      className={`w-full min-h-[40px] px-3.5 py-2 text-left text-sm flex items-center justify-between gap-3 transition-colors duration-150 ${
                        active
                          ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                          : highlighted
                          ? "bg-[var(--surface-raised)] text-[var(--text-display)]"
                          : "text-[var(--text-primary)] hover:bg-[var(--surface-raised)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{opt.label}</div>
                        {opt.hint && (
                          <div
                            className={`text-[11px] font-mono truncate ${
                              active ? "opacity-75" : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {opt.hint}
                          </div>
                        )}
                      </div>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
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
