"use client";

import Link from "next/link";
import { Check, ChevronDown, HelpCircle, Layers, LocateFixed, Minus, PenTool, Plus, X } from "lucide-react";
import { useState } from "react";
import type { FaqItem } from "@/lib/seo";
import type { MapAnchor, MapBasemapStyle } from "./LeafletCanvas";

interface MapToolbarControlsProps {
  faqItems: FaqItem[];
  radiusKm: number;
  roomsCount: number;
  activeAnchor: MapAnchor;
  roomsListHref?: string;
  basemapStyle: MapBasemapStyle;
  onChangeBasemap: (style: MapBasemapStyle) => void;
  onOpenGlassStage: () => void;
  onLocateMe: () => void;
  isLocating: boolean;
  isUserGps: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
}

const BASEMAP_OPTIONS = [
  { id: "street", label: "Chi tiết phố ngõ" },
  { id: "satellite", label: "Vệ tinh thực tế" },
  { id: "minimal", label: "Nền tối giản" },
] as const;

export function MapToolbarControls({
  faqItems,
  radiusKm,
  roomsCount,
  activeAnchor,
  roomsListHref = "/rooms",
  basemapStyle,
  onChangeBasemap,
  onOpenGlassStage,
  onLocateMe,
  isLocating,
  isUserGps,
  onZoomIn,
  onZoomOut,
}: MapToolbarControlsProps) {
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  return (
    <div className="absolute right-3 top-[132px] z-[480] flex flex-col items-center gap-2 [@media(max-height:500px)]:bottom-3 [@media(max-height:500px)]:left-3 [@media(max-height:500px)]:right-auto [@media(max-height:500px)]:top-auto [@media(max-height:500px)]:flex-row md:bottom-5 md:left-4 md:right-auto md:top-auto md:gap-2.5 lg:bottom-6 lg:left-6">
      {faqItems.length > 0 && (
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setGuideOpen((prev) => !prev);
              setLayerMenuOpen(false);
            }}
            title="Hướng dẫn tìm phòng theo bán kính & khoảng cách"
            aria-label="Hướng dẫn sử dụng bản đồ"
            aria-expanded={guideOpen}
            className={`flex h-11 w-11 items-center justify-center rounded-full shadow-md transition-transform active:scale-95 ${
              guideOpen ? "bg-[#1B5E4B] text-white" : "bg-white text-[#161B19] hover:bg-stone-50"
            }`}
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
          </button>
          {guideOpen && (
            <div className="animate-map-dropdown absolute right-12 top-0 z-[540] w-[300px] max-w-[calc(100vw-76px)] rounded-2xl border border-[#161B19]/10 bg-white/95 p-4 shadow-[0_24px_56px_-14px_rgba(22,27,25,0.28)] backdrop-blur-xl sm:w-[340px] [@media(max-height:500px)]:bottom-12 [@media(max-height:500px)]:left-0 [@media(max-height:500px)]:right-auto [@media(max-height:500px)]:top-auto md:bottom-0 md:left-12 md:right-auto md:top-auto">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#1B5E4B]">
                  Hướng dẫn bản đồ ({radiusKm} km)
                </p>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  aria-label="Đóng hướng dẫn bản đồ"
                  className="grid h-9 w-9 place-items-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mb-2.5 text-[11.5px] leading-5 text-[#59635F]">
                Đang quét <strong className="text-[#161B19]">{roomsCount} phòng</strong> trong bán kính{" "}
                <strong className="text-[#161B19]">{radiusKm} km đường chim bay</strong> quanh{" "}
                <strong className="text-[#161B19]">{activeAnchor.label}</strong>.
              </p>
              <div className="max-h-[40dvh] space-y-1.5 overflow-y-auto pr-0.5">
                {faqItems.map((item, idx) => (
                  <details
                    key={item.question}
                    open={idx === 0}
                    className="group rounded-xl border border-stone-200/80 bg-[#F8F7F4]/80 px-3 py-2 text-xs text-[#161B19]"
                  >
                    <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
                      <span>{item.question}</span>
                      <ChevronDown
                        className="h-3.5 w-3.5 shrink-0 text-[#59635F] transition-transform duration-200 group-open:rotate-180"
                        aria-hidden="true"
                      />
                    </summary>
                    <p className="mt-2 border-t border-stone-200/70 pt-2 text-[11.5px] leading-5 text-[#59635F]">
                      {item.answer}
                    </p>
                  </details>
                ))}
              </div>
              <Link
                href={roomsListHref}
                className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#161B19] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
              >
                Chuyển sang trang Danh sách phòng
              </Link>
            </div>
          )}
        </div>
      )}

      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setLayerMenuOpen((prev) => !prev);
            setGuideOpen(false);
          }}
          title="Chuyển kiểu bản đồ (Chi tiết phố ngõ / Vệ tinh / Tối giản)"
          aria-label="Chuyển kiểu bản đồ"
          aria-expanded={layerMenuOpen}
          className={`flex h-11 w-11 items-center justify-center rounded-full shadow-md transition-transform active:scale-95 ${
            layerMenuOpen || basemapStyle === "satellite"
              ? "bg-[#1B5E4B] text-white"
              : "bg-white text-[#161B19] hover:bg-stone-50"
          }`}
        >
          <Layers className="h-4 w-4" aria-hidden="true" />
        </button>
        {layerMenuOpen && (
          <div className="animate-map-dropdown absolute right-12 top-0 z-[520] w-44 space-y-1 rounded-2xl border border-[#161B19]/10 bg-white/95 p-1.5 shadow-[0_20px_48px_-12px_rgba(22,27,25,0.24)] backdrop-blur-xl [@media(max-height:500px)]:bottom-12 [@media(max-height:500px)]:left-0 [@media(max-height:500px)]:right-auto [@media(max-height:500px)]:top-auto md:bottom-0 md:left-12 md:right-auto md:top-auto">
            {BASEMAP_OPTIONS.map((layerOpt) => {
              const active = basemapStyle === layerOpt.id;
              return (
                <button
                  key={layerOpt.id}
                  type="button"
                  onClick={() => {
                    onChangeBasemap(layerOpt.id);
                    setLayerMenuOpen(false);
                  }}
                  className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    active ? "bg-[#EAF4F0] text-[#1B5E4B]" : "text-[#161B19] hover:bg-[#F8F7F4]"
                  }`}
                >
                  <span>{layerOpt.label}</span>
                  {active && <Check className="h-3.5 w-3.5 text-[#1B5E4B]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onOpenGlassStage}
        title="Chỉnh lại bán kính vùng tìm kiếm"
        aria-label="Chỉnh lại bán kính vùng tìm kiếm"
        className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#141414] shadow-md transition-transform hover:bg-stone-50 active:scale-95"
      >
        <PenTool className="h-4 w-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={onLocateMe}
        title={isUserGps ? "Tắt định vị vị trí của tôi" : "Định vị vị trí của tôi"}
        aria-label={isUserGps ? "Tắt định vị vị trí của tôi" : "Định vị vị trí của tôi"}
        aria-pressed={isUserGps}
        className={`flex h-11 w-11 items-center justify-center rounded-full shadow-md transition-transform active:scale-95 ${
          isUserGps ? "bg-[#133829] text-white" : "bg-white text-[#141414] hover:bg-stone-50"
        }`}
      >
        <LocateFixed className={`h-4 w-4 ${isLocating ? "animate-spin" : ""}`} aria-hidden="true" />
      </button>

      <div className="flex flex-col overflow-hidden rounded-full border border-stone-100 bg-white shadow-md [@media(max-height:500px)]:flex-row">
        <button
          type="button"
          onClick={onZoomIn}
          aria-label="Phóng to bản đồ"
          className="flex h-11 w-11 items-center justify-center border-b border-stone-100 text-[#141414] transition-colors hover:bg-stone-50 [@media(max-height:500px)]:border-b-0 [@media(max-height:500px)]:border-r"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          aria-label="Thu nhỏ bản đồ"
          className="flex h-11 w-11 items-center justify-center text-[#141414] transition-colors hover:bg-stone-50"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
