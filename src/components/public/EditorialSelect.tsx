"use client";

import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";

interface EditorialSelectOption {
  value: string;
  label: string;
  description?: string;
}

interface EditorialSelectProps {
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly EditorialSelectOption[];
  ariaLabel: string;
  /** Nhãn nhỏ phía trên giá trị (hữu ích cho form Liquid Glass trên /map) */
  microLabel?: string;
  icon?: ReactNode;
  variant?: "inline" | "boxed" | "glass";
  className?: string;
  menuMinWidth?: number;
}

type MenuPosition = {
  left: number;
  top: number;
  width: number;
  openUpward: boolean;
};

export function EditorialSelect({
  name,
  value,
  onChange,
  options,
  ariaLabel,
  microLabel,
  icon,
  variant = "inline",
  className = "",
  menuMinWidth = 210,
}: EditorialSelectProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  const selectedIndex = Math.max(
    0,
    options.findIndex((item) => item.value === value),
  );
  const selectedOption = options[selectedIndex] ?? options[0];

  const computePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estimatedHeight = Math.min(310, options.length * 44 + 20);
    const spaceBelow = vh - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight + 16 && rect.top > estimatedHeight + 16;

    const width = Math.max(rect.width, menuMinWidth);
    const maxLeft = Math.max(12, vw - width - 12);
    const left = Math.min(Math.max(12, rect.left), maxLeft);
    const top = openUpward ? rect.top - 8 : rect.bottom + 8;

    setMenuPos({ left, top, width, openUpward });
  }, [options.length, menuMinWidth]);

  useEffect(() => {
    if (!open) return;
    computePosition();
    setHighlightedIndex(selectedIndex);

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScrollOrResize = () => computePosition();

    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, { passive: true, capture: true });
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, { capture: true });
    };
  }, [open, computePosition, selectedIndex]);

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setHighlightedIndex((prev) => (prev + 1) % options.length);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setHighlightedIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
      }
      return;
    }
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && open && highlightedIndex >= 0) {
      event.preventDefault();
      const target = options[highlightedIndex];
      if (target) handleSelect(target.value);
    }
  };

  const triggerVariantClass =
    variant === "boxed"
      ? `min-h-11 rounded-2xl border px-3.5 md:min-h-12 md:px-4 ${
          open
            ? "border-[#1B5E4B] bg-white shadow-[0_0_0_3px_rgba(27,94,75,0.1)]"
            : "border-[#E6E3DC] bg-[#F8F7F4]/85 hover:border-[#1B5E4B]/40 hover:bg-white"
        }`
      : variant === "glass"
        ? `rounded-xl border px-3.5 py-2.5 backdrop-blur-md ${
            open
              ? "border-[#1B5E4B]/50 bg-white shadow-[0_8px_24px_-10px_rgba(27,94,75,0.22)]"
              : "border-white bg-white/80 hover:bg-white"
          }`
        : `min-h-11 rounded-xl px-3 md:min-h-14 md:rounded-2xl md:px-4 ${
            open ? "bg-[#EAF4F0]/75 text-[#1B5E4B]" : "bg-transparent hover:bg-[#F8F7F4]"
          }`;

  const menuPortal =
    open && menuPos ? (
      <div
        ref={menuRef}
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel}
        style={{
          position: "fixed",
          left: menuPos.left,
          top: menuPos.top,
          width: menuPos.width,
          transform: menuPos.openUpward ? "translateY(-100%)" : undefined,
        }}
        className="animate-map-dropdown z-[980] overflow-hidden rounded-2xl border border-[#161B19]/10 bg-white/95 p-1.5 shadow-[0_22px_54px_-14px_rgba(22,27,25,0.24),0_4px_14px_-4px_rgba(22,27,25,0.08)] backdrop-blur-xl"
      >
          <div className="max-h-[280px] space-y-0.5 overflow-y-auto">
            {options.map((option, idx) => {
              const isSelected = option.value === value;
              const isHighlighted = idx === highlightedIndex;

              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => handleSelect(option.value)}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                    isSelected
                      ? "bg-[#EAF4F0] font-semibold text-[#1B5E4B]"
                      : isHighlighted
                        ? "bg-[#F8F7F4] font-medium text-[#161B19]"
                        : "font-medium text-[#161B19] hover:bg-[#F8F7F4]"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{option.label}</span>
                    {option.description && (
                      <span className="mt-0.5 block truncate text-[11px] font-normal text-[#59635F]">
                        {option.description}
                      </span>
                    )}
                  </span>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />}
                </button>
              );
            })}
        </div>
      </div>
    ) : null;

  return (
    <div className={`relative w-full ${className}`}>
      {name && <input type="hidden" name={name} value={value} readOnly />}
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-all ${triggerVariantClass}`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {icon && <span className="shrink-0 text-[#59635F]">{icon}</span>}
          <span className="min-w-0 flex-1">
            {microLabel && (
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#59635F]">
                {microLabel}
              </span>
            )}
            <span
              className={`block truncate ${
                microLabel
                  ? "mt-0.5 text-[13.5px] font-bold text-[#161B19]"
                  : "text-xs font-semibold text-[#161B19] sm:text-sm md:font-medium"
              }`}
            >
              {selectedOption?.label ?? ""}
            </span>
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
            open ? "rotate-180 text-[#1B5E4B]" : "text-[#59635F]"
          }`}
          aria-hidden="true"
        />
      </button>

      {mounted && createPortal(menuPortal, document.body)}
    </div>
  );
}
