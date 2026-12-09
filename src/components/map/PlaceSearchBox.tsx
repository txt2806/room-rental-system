"use client";

import { Loader2, MapPin, Navigation, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PlaceSuggestion } from "@/lib/places";

interface PlaceSearchBoxProps {
  variant: "glass" | "floating";
  value: string;
  onChange: (value: string) => void;
  onSelectSuggestion: (suggestion: PlaceSuggestion) => Promise<void> | void;
  onClear: () => void;
  onEnterSubmit?: () => void;
  biasLat: number;
  biasLng: number;
  placeholder: string;
  onLocateMe?: () => void;
  isLocating?: boolean;
  isLocated?: boolean;
  hasAnchor?: boolean;
  inputId: string;
}

export function PlaceSearchBox({
  variant,
  value,
  onChange,
  onSelectSuggestion,
  onClear,
  onEnterSubmit,
  biasLat,
  biasLng,
  placeholder,
  onLocateMe,
  isLocating = false,
  isLocated = false,
  hasAnchor = false,
  inputId,
}: PlaceSearchBoxProps) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const skipNextFetchRef = useRef(false);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  useEffect(() => {
    const trimmed = value.trim();
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    if (trimmed.length < 1) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          q: trimmed,
          lat: String(biasLat),
          lng: String(biasLng),
        });
        const response = await fetch(`/api/places/autocomplete?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("autocomplete failed");
        const payload = (await response.json()) as { suggestions?: PlaceSuggestion[] };
        setSuggestions(payload.suggestions ?? []);
        setActiveIndex(-1);
      } catch (error) {
        if ((error as { name?: string })?.name !== "AbortError") {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, biasLat, biasLng]);

  const handlePick = async (suggestion: PlaceSuggestion) => {
    skipNextFetchRef.current = true;
    setResolvingId(suggestion.id);
    try {
      await onSelectSuggestion(suggestion);
      setOpen(false);
      setActiveIndex(-1);
    } finally {
      setResolvingId(null);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "Enter") {
      if (open && activeIndex >= 0 && suggestions[activeIndex]) {
        event.preventDefault();
        void handlePick(suggestions[activeIndex]);
      } else {
        setOpen(false);
        onEnterSubmit?.();
      }
    }
  };

  const showDropdown = open && (loading || suggestions.length > 0);

  return (
    <div ref={containerRef} className="relative w-full">
      {variant === "glass" ? (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-white bg-white/80 p-3.5 shadow-sm backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {loading ? (
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#133829]" aria-hidden="true" />
            ) : (
              <Search className="h-5 w-5 shrink-0 text-stone-400" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              <label
                htmlFor={inputId}
                className="block text-[10px] font-semibold uppercase tracking-wider text-stone-400"
              >
                Khu vực / Địa chỉ / Trường học
              </label>
              <input
                id={inputId}
                type="text"
                autoComplete="off"
                role="combobox"
                aria-expanded={showDropdown}
                aria-autocomplete="list"
                aria-controls={`${inputId}-listbox`}
                value={value}
                onFocus={() => setOpen(true)}
                onChange={(event) => {
                  onChange(event.target.value);
                  setOpen(true);
                }}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                className="w-full bg-transparent text-[15px] font-bold text-[#141414] placeholder:font-normal placeholder:text-stone-400 focus:outline-none"
              />
            </div>
            {(value || hasAnchor) && (
              <button
                type="button"
                onClick={() => {
                  skipNextFetchRef.current = true;
                  onClear();
                  setSuggestions([]);
                  setOpen(false);
                }}
                aria-label="Xóa địa điểm đang chọn"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-stone-400 transition-colors hover:bg-stone-100 hover:text-[#141414]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {onLocateMe && (
            <button
              type="button"
              onClick={onLocateMe}
              disabled={isLocating}
              title={isLocated ? "Bấm để tắt định vị GPS" : "Định vị vị trí của tôi"}
              aria-pressed={isLocated}
              className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold transition-[color,background-color,border-color,transform] duration-200 active:scale-95 ${
                isLocated
                  ? "border border-[#133829]/30 bg-[#133829]/[0.12] text-[#133829] hover:bg-[#133829]/20"
                  : "bg-[#141414] text-white hover:bg-black"
              }`}
            >
              <Navigation className={`h-3.5 w-3.5 ${isLocating ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>{isLocating ? "Đang định vị..." : isLocated ? "Tắt vị trí" : "Vị trí của tôi"}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex w-full max-w-full items-center justify-between gap-2 rounded-2xl border border-white bg-white/95 px-3.5 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.06)] backdrop-blur-md transition-colors hover:bg-white sm:w-[340px]">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {loading ? (
              <Loader2 className="h-[18px] w-[18px] shrink-0 animate-spin text-[#133829]" aria-hidden="true" />
            ) : (
              <Search className="h-[18px] w-[18px] shrink-0 text-stone-400" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              <label
                htmlFor={inputId}
                className="mb-1 block text-[10px] font-medium leading-none text-stone-400"
              >
                Khu vực
              </label>
              <input
                id={inputId}
                type="text"
                autoComplete="off"
                role="combobox"
                aria-expanded={showDropdown}
                aria-autocomplete="list"
                aria-controls={`${inputId}-listbox`}
                value={value}
                onFocus={() => setOpen(true)}
                onChange={(event) => {
                  onChange(event.target.value);
                  setOpen(true);
                }}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                className="block w-full bg-transparent text-[14px] font-bold leading-none text-[#141414] placeholder:font-normal placeholder:text-stone-400 focus:outline-none"
              />
            </div>
          </div>

          {(value || hasAnchor) && (
            <button
              type="button"
              onClick={() => {
                skipNextFetchRef.current = true;
                onClear();
                setSuggestions([]);
                setOpen(false);
              }}
              aria-label="Xóa khu vực"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-stone-300 text-stone-500 transition-colors hover:border-stone-500 hover:text-[#141414]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {showDropdown && (
        <div
          id={`${inputId}-listbox`}
          role="listbox"
          aria-label="Gợi ý địa điểm"
          className={`animate-map-dropdown absolute left-0 right-0 top-full z-[900] mt-2.5 overflow-hidden rounded-2xl border border-[#161B19]/10 bg-white/95 shadow-[0_24px_56px_-14px_rgba(22,27,25,0.24),0_4px_14px_-4px_rgba(22,27,25,0.08)] backdrop-blur-xl ${
            variant === "floating" ? "max-w-[360px]" : ""
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#E6E3DC]/80 px-3.5 py-2 text-[10.5px] font-semibold uppercase tracking-wider text-[#59635F]">
            <span>Gợi ý địa điểm</span>
            {suggestions.length > 0 && (
              <span className="rounded-full bg-[#EAF4F0] px-2 py-0.5 text-[10px] font-bold text-[#1B5E4B]">
                {suggestions.length} kết quả
              </span>
            )}
          </div>
          {loading && suggestions.length === 0 ? (
            <div className="flex items-center gap-2.5 px-4 py-4 text-xs font-medium text-[#59635F]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1B5E4B]" aria-hidden="true" />
              <span>Đang tìm gợi ý địa điểm...</span>
            </div>
          ) : (
            <ul className="map-scrollbar max-h-[296px] space-y-0.5 overflow-y-auto p-1.5">
              {suggestions.map((item, idx) => {
                const isHighlighted = idx === activeIndex;
                const isResolving = resolvingId === item.id;
                return (
                  <li key={item.id} role="option" aria-selected={isHighlighted}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        void handlePick(item);
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        isHighlighted ? "bg-[#EAF4F0]/90" : "bg-transparent hover:bg-[#F8F7F4]"
                      }`}
                    >
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl transition-colors ${
                          isHighlighted
                            ? "bg-[#1B5E4B] text-white shadow-sm"
                            : "bg-[#F8F7F4] text-[#1B5E4B]"
                        }`}
                      >
                        {isResolving ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold text-[#161B19]">
                          {item.mainText}
                        </span>
                        <span className="mt-0.5 block truncate text-[11.5px] text-[#59635F]">
                          {item.secondaryText}
                        </span>
                      </span>

                      {item.category && (
                        <span
                          className={`hidden shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold sm:inline ${
                            isHighlighted
                              ? "bg-white/90 text-[#1B5E4B]"
                              : "bg-[#F8F7F4] text-[#59635F]"
                          }`}
                        >
                          {item.category}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
