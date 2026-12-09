"use client";

import Link from "next/link";
import { ChevronDown, MapPin, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import type { FaqItem } from "@/lib/seo";
import type { PlaceSuggestion } from "@/lib/places";
import { EditorialSelect } from "@/components/public/EditorialSelect";
import type { MapAnchor } from "./LeafletCanvas";
import { PlaceSearchBox } from "./PlaceSearchBox";
import { PRICE_OPTIONS, STATUS_OPTIONS } from "./map-config";

interface MapGlassSearchStageProps {
  visible: boolean;
  regionInput: string;
  onRegionInputChange: (val: string) => void;
  onSelectPlaceSuggestion: (suggestion: PlaceSuggestion) => Promise<void> | void;
  onClearAnchor: () => void;
  onSearchRadius: () => void;
  biasLat: number;
  biasLng: number;
  serviceArea: string;
  onLocateMe: () => void;
  isLocating: boolean;
  isLocated: boolean;
  hasAnchor: boolean;
  activeAnchor: MapAnchor;
  radiusKm: number;
  onRadiusKmChange: (km: number) => void;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  price: string;
  onPriceChange: (val: string) => void;
  roomsCount: number;
  faqItems: FaqItem[];
}

export function MapGlassSearchStage({
  visible,
  regionInput,
  onRegionInputChange,
  onSelectPlaceSuggestion,
  onClearAnchor,
  onSearchRadius,
  biasLat,
  biasLng,
  serviceArea,
  onLocateMe,
  isLocating,
  isLocated,
  hasAnchor,
  activeAnchor,
  radiusKm,
  onRadiusKmChange,
  statusFilter,
  onStatusFilterChange,
  price,
  onPriceChange,
  roomsCount,
  faqItems,
}: MapGlassSearchStageProps) {
  return (
    <div
      aria-hidden={!visible}
      className={`absolute inset-x-2.5 bottom-[max(10px,env(safe-area-inset-bottom))] top-2.5 z-[650] flex items-center justify-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] sm:bottom-3 sm:left-auto sm:right-3 sm:top-3 lg:bottom-4 lg:right-4 lg:top-4 ${
        visible
          ? "pointer-events-auto translate-x-0 translate-y-0 scale-100 opacity-100"
          : "pointer-events-none -translate-x-[52vw] -translate-y-[34vh] scale-[0.45] opacity-0"
      }`}
    >
      <div className="liquid-glass custom-scrollbar relative flex h-full w-full flex-col justify-between overflow-x-hidden overflow-y-auto rounded-[22px] p-4 sm:w-[min(460px,56vw)] sm:rounded-[24px] sm:p-6 lg:w-[620px] lg:p-8">
        <div className="pointer-events-none absolute -left-24 -top-24 h-56 w-56 rounded-full bg-white/60 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-20 h-60 w-60 rounded-full bg-[#133829]/[0.12] blur-2xl" />

        <div>
          <div className="relative mb-5 flex items-center justify-between">
            <div>
              <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-white bg-white/75 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#133829] shadow-sm">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Liquid Glass Radar
              </span>
              <h2 className="font-display text-[22px] font-bold leading-tight text-[#141414]">
                Tìm kiếm trọ theo bán kính
              </h2>
              <p className="mt-0.5 text-[13px] text-stone-600">
                Xác định vị trí hoặc chọn gợi ý bản đồ trước khi quét phòng
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white bg-white/70 shadow-inner">
              <MapPin className="h-6 w-6 text-[#141414]" aria-hidden="true" />
            </div>
          </div>

          <div className="relative space-y-4">
            <PlaceSearchBox
              variant="glass"
              inputId="map-glass-region"
              value={regionInput}
              onChange={onRegionInputChange}
              onSelectSuggestion={onSelectPlaceSuggestion}
              onClear={onClearAnchor}
              onEnterSubmit={onSearchRadius}
              biasLat={biasLat}
              biasLng={biasLng}
              placeholder={
                serviceArea
                  ? `Nhập đường, quận hoặc trường tại ${serviceArea}...`
                  : "Nhập tên đường, quận, trường học..."
              }
              onLocateMe={onLocateMe}
              isLocating={isLocating}
              isLocated={isLocated}
              hasAnchor={hasAnchor}
            />

            <div className="rounded-2xl border border-white bg-white/75 p-4 shadow-sm backdrop-blur-md">
              <div className="mb-2.5 flex items-center justify-between">
                <label
                  htmlFor="map-radius-slider-glass"
                  className="flex items-center gap-1.5 text-[13px] font-semibold text-stone-700"
                >
                  <SlidersHorizontal className="h-4 w-4 text-stone-500" aria-hidden="true" />
                  Bán kính tìm kiếm quanh {activeAnchor.label}
                </label>
                <span className="price-number rounded-lg bg-[#1B5E4B] px-2.5 py-0.5 text-[13px] font-bold text-white">
                  {radiusKm} km
                </span>
              </div>
              <input
                id="map-radius-slider-glass"
                type="range"
                min={1}
                max={15}
                step={1}
                value={radiusKm}
                aria-valuetext={`${radiusKm} km đường chim bay`}
                onChange={(e) => onRadiusKmChange(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer rounded-lg bg-stone-300 accent-[#1B5E4B]"
              />
              <div className="mt-1.5 flex justify-between text-[11px] font-medium text-stone-500">
                <span>1 km (Gần nhất)</span>
                <span>8 km</span>
                <span>15 km (Mở rộng)</span>
              </div>
              <p className="mt-2 text-[11.5px] leading-5 text-stone-600">
                Bán kính tính theo đường chim bay để lọc nhanh khu vực; mở từng phòng để xem{" "}
                <strong>Chỉ đường</strong> thực tế trên Google Maps.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
              <EditorialSelect
                value={statusFilter}
                onChange={onStatusFilterChange}
                options={STATUS_OPTIONS}
                ariaLabel="Chọn tình trạng phòng"
                microLabel="Tình trạng phòng"
                variant="glass"
                menuMinWidth={190}
              />

              <EditorialSelect
                value={price}
                onChange={onPriceChange}
                options={PRICE_OPTIONS}
                ariaLabel="Chọn khoảng giá thuê"
                microLabel="Khoảng giá"
                variant="glass"
                menuMinWidth={200}
              />
            </div>
          </div>
        </div>

        <div className="space-y-3 pb-[max(4px,env(safe-area-inset-bottom))] pt-4">
          <button
            type="button"
            onClick={onSearchRadius}
            className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#141414] px-4 py-3.5 text-center text-sm font-semibold leading-snug text-white shadow-[0_12px_28px_-6px_rgba(0,0,0,0.35)] transition-all hover:bg-black active:scale-[0.99] sm:text-[15px]"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Quét bán kính {radiusKm} km &amp; Tải danh sách trọ ({roomsCount})</span>
          </button>

          {faqItems.length > 0 && (
            <section
              aria-label="Hướng dẫn tìm phòng trên bản đồ"
              className="rounded-2xl border border-white/90 bg-white/75 p-3.5 text-left backdrop-blur-md"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-[#1B5E4B]">
                  Hướng dẫn dùng bản đồ
                </p>
                <Link
                  href="/rooms"
                  className="text-[11.5px] font-semibold text-[#161B19] underline decoration-[#1B5E4B]/50 underline-offset-2 hover:text-[#1B5E4B]"
                >
                  Xem dạng danh sách
                </Link>
              </div>
              <div className="space-y-1.5">
                {faqItems.map((item) => (
                  <details
                    key={item.question}
                    className="group rounded-xl border border-stone-200/70 bg-white/85 px-3 py-2 text-xs text-[#161B19]"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
                      <span>{item.question}</span>
                      <ChevronDown
                        className="h-3.5 w-3.5 shrink-0 text-[#59635F] transition-transform duration-200 group-open:rotate-180"
                        aria-hidden="true"
                      />
                    </summary>
                    <p className="mt-2 border-t border-stone-100 pt-2 text-[11.5px] leading-5 text-[#59635F]">
                      {item.answer}
                    </p>
                  </details>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
