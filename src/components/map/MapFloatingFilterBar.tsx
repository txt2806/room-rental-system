"use client";

import { Check, ChevronDown, MoreHorizontal, X } from "lucide-react";
import type { RefObject } from "react";
import type { PlaceSuggestion } from "@/lib/places";
import { PlaceSearchBox } from "./PlaceSearchBox";
import { AREA_OPTIONS, PRICE_OPTIONS, STATUS_OPTIONS } from "./map-config";

interface MapFloatingFilterBarProps {
  visible: boolean;
  filterBarRef: RefObject<HTMLDivElement | null>;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  price: string;
  onPriceChange: (val: string) => void;
  radiusKm: number;
  onRadiusKmChange: (km: number) => void;
  minArea: number;
  onMinAreaChange: (sqm: number) => void;
  openPillMenu: "radius" | "area" | null;
  onTogglePillMenu: (menu: "radius" | "area" | null) => void;
  onOpenGlassStage: () => void;
  regionInput: string;
  onRegionInputChange: (val: string) => void;
  onSelectPlaceSuggestion: (suggestion: PlaceSuggestion) => Promise<void> | void;
  onClearAnchor: () => void;
  biasLat: number;
  biasLng: number;
  serviceArea: string;
  hasAnchor: boolean;
}

export function MapFloatingFilterBar({
  visible,
  filterBarRef,
  statusFilter,
  onStatusFilterChange,
  price,
  onPriceChange,
  radiusKm,
  onRadiusKmChange,
  minArea,
  onMinAreaChange,
  openPillMenu,
  onTogglePillMenu,
  onOpenGlassStage,
  regionInput,
  onRegionInputChange,
  onSelectPlaceSuggestion,
  onClearAnchor,
  biasLat,
  biasLng,
  serviceArea,
  hasAnchor,
}: MapFloatingFilterBarProps) {
  const priceLabel = PRICE_OPTIONS.find((item) => item.value === price)?.label ?? "Mọi mức giá";
  const statusLabel = STATUS_OPTIONS.find((item) => item.value === statusFilter)?.label ?? "Tất cả";
  const areaLabel = AREA_OPTIONS.find((item) => item.value === minArea)?.label ?? "Mọi diện tích";

  return (
    <div
      ref={filterBarRef}
      aria-hidden={!visible}
      className={`absolute left-3 right-3 top-3 z-[550] flex flex-col gap-2 transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] md:left-4 md:right-auto md:top-3 md:max-w-[calc(100%-436px)] lg:left-6 lg:top-4 lg:max-w-[calc(100%-676px)] lg:gap-3 ${
        visible
          ? "pointer-events-auto translate-x-0 translate-y-0 scale-100 opacity-100"
          : "pointer-events-none translate-x-[45vw] translate-y-[12vh] scale-75 opacity-0"
      }`}
    >
      <div className="scrollbar-none flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
        <div className="flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-[#161B19] pl-3 pr-1.5 text-xs font-medium text-white shadow-sm sm:pl-3.5 sm:text-[13px]">
          <button type="button" onClick={onOpenGlassStage} className="min-h-11 py-2">
            Trạng thái: {statusLabel}
          </button>
          <button
            type="button"
            onClick={() => (statusFilter !== "all" ? onStatusFilterChange("all") : onOpenGlassStage())}
            aria-label="Xóa hoặc mở bộ lọc trạng thái"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 transition-colors hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-[#161B19] pl-3 pr-1.5 text-xs font-medium text-white shadow-sm sm:pl-3.5 sm:text-[13px]">
          <button type="button" onClick={onOpenGlassStage} className="min-h-11 py-2">
            Giá: {priceLabel}
          </button>
          <button
            type="button"
            onClick={() => (price !== "all" ? onPriceChange("all") : onOpenGlassStage())}
            aria-label="Xóa hoặc mở bộ lọc giá"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 transition-colors hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onTogglePillMenu(openPillMenu === "radius" ? null : "radius")}
          aria-expanded={openPillMenu === "radius"}
          className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-xs font-semibold shadow-sm transition-all sm:gap-2 sm:text-[13px] ${
            openPillMenu === "radius"
              ? "border-[#1B5E4B] bg-[#EAF4F0] text-[#1B5E4B]"
              : "border-white bg-white/95 text-[#161B19] hover:bg-white"
          }`}
        >
          <span>Bán kính ({radiusKm} km)</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-200 ${
              openPillMenu === "radius" ? "rotate-180 text-[#1B5E4B]" : "text-[#59635F]"
            }`}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={() => onTogglePillMenu(openPillMenu === "area" ? null : "area")}
          aria-expanded={openPillMenu === "area"}
          className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-xs font-semibold shadow-sm transition-all sm:gap-2 sm:text-[13px] ${
            openPillMenu === "area"
              ? "border-[#1B5E4B] bg-[#EAF4F0] text-[#1B5E4B]"
              : "border-white bg-white/95 text-[#161B19] hover:bg-white"
          }`}
        >
          <span>{minArea > 0 ? areaLabel : "Diện tích"}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-200 ${
              openPillMenu === "area" ? "rotate-180 text-[#1B5E4B]" : "text-[#59635F]"
            }`}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={onOpenGlassStage}
          title="Mở bộ lọc Liquid Glass"
          aria-label="Mở bộ lọc Liquid Glass"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white bg-white/95 text-[#141414] shadow-sm hover:bg-white"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Popover đặt ngoài hàng cuộn ngang để không bao giờ bị cắt trên Mobile */}
      {openPillMenu === "radius" && (
        <div className="animate-map-dropdown relative z-[900] w-64 max-w-[calc(100vw-24px)] rounded-2xl border border-[#161B19]/10 bg-white/95 p-4 shadow-[0_22px_54px_-14px_rgba(22,27,25,0.24)] backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between text-xs font-semibold text-[#161B19]">
            <label htmlFor="map-radius-slider-bar">Bán kính quét phòng</label>
            <span className="price-number rounded-full bg-[#1B5E4B] px-2.5 py-0.5 text-white">
              {radiusKm} km
            </span>
          </div>
          <input
            id="map-radius-slider-bar"
            type="range"
            min={1}
            max={15}
            step={1}
            value={radiusKm}
            aria-valuetext={`${radiusKm} km đường chim bay`}
            onChange={(e) => onRadiusKmChange(Number(e.target.value))}
            className="h-2 w-full cursor-pointer rounded-lg bg-[#E6E3DC] accent-[#1B5E4B]"
          />
          <div className="mt-2 flex justify-between text-[10.5px] font-medium text-[#59635F]">
            <span>1 km</span>
            <span>8 km</span>
            <span>15 km</span>
          </div>
        </div>
      )}

      {openPillMenu === "area" && (
        <div className="animate-map-dropdown relative z-[900] w-52 max-w-[calc(100vw-24px)] space-y-0.5 rounded-2xl border border-[#161B19]/10 bg-white/95 p-1.5 shadow-[0_22px_54px_-14px_rgba(22,27,25,0.24)] backdrop-blur-xl">
          {AREA_OPTIONS.map((opt) => {
            const isActive = minArea === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onMinAreaChange(opt.value);
                  onTogglePillMenu(null);
                }}
                className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                  isActive ? "bg-[#EAF4F0] text-[#1B5E4B]" : "text-[#161B19] hover:bg-[#F8F7F4]"
                }`}
              >
                <span>{opt.label}</span>
                {isActive && <Check className="h-3.5 w-3.5 text-[#1B5E4B]" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}

      <PlaceSearchBox
        variant="floating"
        inputId="map-floating-region"
        value={regionInput}
        onChange={onRegionInputChange}
        onSelectSuggestion={onSelectPlaceSuggestion}
        onClear={onClearAnchor}
        biasLat={biasLat}
        biasLng={biasLng}
        placeholder={
          serviceArea
            ? `Nhập đường, quận hoặc trường tại ${serviceArea}...`
            : "Nhập tên đường, quận, trường học..."
        }
        hasAnchor={hasAnchor}
      />
    </div>
  );
}
