"use client";

import Image from "next/image";
import { Heart, SlidersHorizontal } from "lucide-react";
import type { CSSProperties, MutableRefObject, RefObject } from "react";
import { formatVnd } from "@/lib/format";
import type { RoomStatus, SiteSettings } from "@/lib/types";
import type { NearbyRoom, SwapTransitionState } from "./map-config";
import { RoomHeroContent } from "./RoomHeroContent";

interface SaveSnapshot {
  code: string;
  slug: string;
  title: string;
  district: string;
  address?: string;
  basePrice: number;
  areaSqm?: number;
  status?: RoomStatus;
  coverImage?: string;
}

interface MapRoomDetailPanelProps {
  rooms: NearbyRoom[];
  selectedProperty: NearbyRoom | null;
  settings: SiteSettings;
  activeImageIdx: number;
  onChangeImageIdx: (idx: number) => void;
  onBackToList: () => void;
  onSelectRoom: (id: string) => void;
  onResetAllFilters: () => void;
  savedIds: string[];
  onToggleSaved: (id: string, snapshot: SaveSnapshot) => void;
  swapTransition: SwapTransitionState | null;
  borderRect: { left: number; width: number; height: number; ready: boolean };
  heroCardRef: RefObject<HTMLDivElement | null>;
  bottomScrollRef: RefObject<HTMLDivElement | null>;
  bottomTrackRef: RefObject<HTMLDivElement | null>;
  bottomCardRefs: MutableRefObject<Record<string, HTMLDivElement | null>>;
}

export function MapRoomDetailPanel({
  rooms,
  selectedProperty,
  settings,
  activeImageIdx,
  onChangeImageIdx,
  onBackToList,
  onSelectRoom,
  onResetAllFilters,
  savedIds,
  onToggleSaved,
  swapTransition,
  borderRect,
  heroCardRef,
  bottomScrollRef,
  bottomTrackRef,
  bottomCardRefs,
}: MapRoomDetailPanelProps) {
  return (
    <div className="relative flex h-full flex-col justify-between gap-2.5 sm:gap-3">
      {selectedProperty ? (
        <>
          <div
            ref={heroCardRef}
            className={`custom-scrollbar grid min-h-0 flex-1 grid-cols-1 items-start gap-3 overflow-y-auto pr-0.5 lg:grid-cols-12 lg:items-stretch lg:gap-5 ${
              swapTransition ? "pointer-events-none opacity-0" : "opacity-100"
            }`}
          >
            <RoomHeroContent
              room={selectedProperty}
              settings={settings}
              activeImageIdx={activeImageIdx}
              onChangeImageIdx={onChangeImageIdx}
              onBackToList={onBackToList}
            />
          </div>

          {/* Dải thẻ ngang + Sliding Border — ẩn ảnh thumb trên mobile hẹp/xoay ngang để ưu tiên nội dung & 3 nút liên hệ */}
          <div className="shrink-0 border-t border-stone-100 pt-1.5 sm:pt-2">
            <div ref={bottomScrollRef} className="custom-scrollbar overflow-x-auto pb-1">
              <div ref={bottomTrackRef} className="relative flex min-w-full items-stretch gap-2 sm:gap-3">
                {borderRect.ready && (
                  <div
                    style={{
                      transform: `translate3d(${borderRect.left}px, 0, 0)`,
                      width: `${borderRect.width}px`,
                      height: `${borderRect.height}px`,
                      transition: "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                    className="pointer-events-none absolute left-0 top-0 z-20 rounded-[19px] border-[2px] border-[#141414] shadow-md will-change-transform"
                  />
                )}

                {rooms.map((item) => {
                  const isActiveCard = item.id === selectedProperty.id;
                  const isFlyingSlot =
                    swapTransition &&
                    (swapTransition.incomingProp.id === item.id || swapTransition.outgoingProp.id === item.id);
                  const isItemSaved = savedIds.includes(item.id);
                  const cover = item.images[0];

                  return (
                    <div
                      key={item.id}
                      ref={(el) => {
                        bottomCardRefs.current[item.id] = el;
                      }}
                      onClick={() => onSelectRoom(item.id)}
                      className={`w-[152px] shrink-0 cursor-pointer rounded-[16px] border bg-white px-2.5 py-1.5 transition-[border-color,opacity,transform] duration-200 sm:w-[184px] sm:rounded-[18px] sm:p-2.5 ${
                        isActiveCard
                          ? "border-transparent"
                          : "border-stone-200/80 opacity-90 hover:border-stone-300 hover:opacity-100"
                      } ${isFlyingSlot ? "scale-95 opacity-25" : ""}`}
                    >
                      <div className="relative mb-2 hidden h-[76px] w-full overflow-hidden rounded-[12px] bg-stone-100 sm:block lg:h-[84px] [@media(max-height:620px)]:!hidden">
                        {cover && (
                          <Image
                            src={cover}
                            alt={item.title}
                            fill
                            sizes="188px"
                            className="object-cover transition-transform duration-300 hover:scale-105"
                          />
                        )}
                      </div>
                      <div className="px-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="price-number truncate text-[14px] font-extrabold text-[#141414] sm:text-[15px]">
                            {formatVnd(item.basePrice, true)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleSaved(item.id, {
                                code: item.code,
                                slug: item.slug,
                                title: item.title,
                                district: item.district,
                                address: item.address,
                                basePrice: item.basePrice,
                                areaSqm: item.areaSqm,
                                status: item.status,
                                coverImage: item.images[0],
                              });
                            }}
                            aria-label={isItemSaved ? `Bỏ lưu ${item.title}` : `Lưu ${item.title}`}
                            className="-mr-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-stone-400 transition-colors hover:bg-stone-100 hover:text-[#133829]"
                          >
                            <Heart
                              className={`h-4 w-4 ${
                                isItemSaved ? "fill-[#133829] text-[#133829]" : "text-stone-400"
                              }`}
                            />
                          </button>
                        </div>
                        <p className="truncate text-[10.5px] text-stone-500">
                          {item.address}, {item.district}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="grid flex-1 place-items-center p-8 text-center">
          <div>
            <SlidersHorizontal className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
            <p className="mt-3 font-semibold text-[#141414]">Không có phòng trong vùng lọc</p>
            <button
              type="button"
              onClick={onResetAllFilters}
              className="mt-3 min-h-11 rounded-full bg-[#141414] px-5 text-sm font-semibold text-white"
            >
              Xóa bộ lọc
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function MapSwapFlipOverlay({
  swapTransition,
  settings,
}: {
  swapTransition: SwapTransitionState | null;
  settings: SiteSettings;
}) {
  if (!swapTransition) return null;

  const { fromRel, heroRel } = swapTransition;
  const dx = fromRel.left - heroRel.left;
  const dy = fromRel.top - heroRel.top;
  const sx = heroRel.width > 0 ? Math.max(0.15, fromRel.width / heroRel.width) : 1;
  const sy = heroRel.height > 0 ? Math.max(0.15, fromRel.height / heroRel.height) : 1;

  return (
    <div key={swapTransition.animKey} className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
      <div
        style={
          {
            position: "absolute",
            top: `${heroRel.top}px`,
            left: `${heroRel.left}px`,
            width: `${heroRel.width}px`,
            height: `${heroRel.height}px`,
            "--flip-dx": `${dx}px`,
            "--flip-dy": `${dy}px`,
            "--flip-sx": `${sx}`,
            "--flip-sy": `${sy}`,
          } as CSSProperties
        }
        className="animate-fly-morph z-40 grid grid-cols-1 items-stretch gap-4 overflow-hidden rounded-[22px] bg-white shadow-[0_24px_64px_rgba(20,20,19,0.22)] lg:grid-cols-12 lg:gap-5"
      >
        <RoomHeroContent room={swapTransition.incomingProp} settings={settings} activeImageIdx={0} isOverlay />
      </div>
    </div>
  );
}
