"use client";

import Image from "next/image";
import { ArrowDown, Heart, Loader2, MapPin, Maximize2, Mouse, SlidersHorizontal, Users } from "lucide-react";
import type { MutableRefObject, RefObject } from "react";
import { formatVnd } from "@/lib/format";
import { formatDistance } from "@/lib/geo";
import type { RoomStatus } from "@/lib/types";
import type { MapAnchor } from "./LeafletCanvas";
import { getStatusBadgeText, INITIAL_REVEALED_COUNT, type NearbyRoom } from "./map-config";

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

interface MapRoomListPanelProps {
  rooms: NearbyRoom[];
  revealedCount: number;
  onRevealMore: () => void;
  isFetchingRadius: boolean;
  radiusKm: number;
  activeAnchor: MapAnchor;
  onExpandRadius: () => void;
  onResetAllFilters: () => void;
  onSelectRoom: (id: string) => void;
  savedIds: string[];
  onToggleSaved: (id: string, snapshot: SaveSnapshot) => void;
  listScrollRef: RefObject<HTMLDivElement | null>;
  listCardRefs: MutableRefObject<Record<string, HTMLElement | null>>;
  loadMoreSentinelRef: RefObject<HTMLDivElement | null>;
}

export function MapRoomListPanel({
  rooms,
  revealedCount,
  onRevealMore,
  isFetchingRadius,
  radiusKm,
  activeAnchor,
  onExpandRadius,
  onResetAllFilters,
  onSelectRoom,
  savedIds,
  onToggleSaved,
  listScrollRef,
  listCardRefs,
  loadMoreSentinelRef,
}: MapRoomListPanelProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1B5E4B]">
            {isFetchingRadius && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
            {isFetchingRadius
              ? `Đang quét trong bán kính ${radiusKm} km...`
              : `Trong bán kính ${radiusKm} km quanh ${activeAnchor.label}`}
          </span>
          <h2 className="font-display text-[18px] font-bold text-[#141414]">
            Danh sách trọ ({Math.min(revealedCount, rooms.length)}/{rooms.length})
          </h2>
        </div>

        {revealedCount < rooms.length && (
          <button
            type="button"
            onClick={onRevealMore}
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-[#133829]/20 bg-[#133829]/[0.08] px-3.5 py-2 text-[12px] font-semibold text-[#133829]"
          >
            <Mouse className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Xem thêm ({rooms.length - revealedCount})</span>
          </button>
        )}
      </div>

      {rooms.length === 0 ? (
        <div className="grid flex-1 place-items-center p-6 text-center">
          <div>
            <SlidersHorizontal className="mx-auto h-9 w-9 text-stone-400" aria-hidden="true" />
            <p className="mt-3 font-semibold text-[#141414]">
              Không có phòng trong bán kính {radiusKm} km quanh {activeAnchor.label}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {radiusKm < 15 && (
                <button
                  type="button"
                  onClick={onExpandRadius}
                  className="min-h-11 rounded-full bg-[#1B5E4B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#144b3b]"
                >
                  Mở rộng lên {Math.min(15, radiusKm + 3)} km
                </button>
              )}
              <button
                type="button"
                onClick={onResetAllFilters}
                className="min-h-11 rounded-full border border-[#E6E3DC] bg-white px-5 text-sm font-semibold text-[#161B19] hover:border-[#1B5E4B]"
              >
                Xóa bộ lọc
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          ref={listScrollRef}
          className="custom-scrollbar flex-1 space-y-2.5 overflow-y-auto pb-[max(24px,env(safe-area-inset-bottom))] pr-1 sm:space-y-3"
        >
          {rooms.slice(0, revealedCount).map((prop, idx) => {
            const isSaved = savedIds.includes(prop.id);
            const cover = prop.images[0];
            const statusPillClass =
              prop.status === "AVAILABLE"
                ? "bg-white/95 text-[#1B5E4B]"
                : prop.status === "SOON"
                  ? "bg-amber-50/95 text-amber-800"
                  : "bg-stone-900/85 text-white";
            return (
              <article
                key={prop.id}
                ref={(el) => {
                  listCardRefs.current[prop.id] = el;
                }}
                data-room-id={prop.id}
                onClick={() => onSelectRoom(prop.id)}
                style={{ animationDelay: idx < INITIAL_REVEALED_COUNT ? `${idx * 65}ms` : "0ms" }}
                className="animate-slide-right-down group flex cursor-pointer items-start gap-3 rounded-2xl border border-stone-200/80 bg-white p-2.5 shadow-sm transition-[border-color,background-color,box-shadow] duration-200 hover:border-[#141414] hover:bg-stone-50/90 hover:shadow-md sm:items-center sm:gap-4 sm:p-3"
              >
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-stone-100 min-[360px]:w-24 sm:h-28 sm:w-36">
                  {cover && (
                    <Image
                      src={cover}
                      alt={prop.title}
                      fill
                      sizes="144px"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                  <div
                    className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-bold shadow-sm sm:left-2 sm:top-2 sm:text-[11px] ${statusPillClass}`}
                  >
                    {getStatusBadgeText(prop.status)}
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-1">
                    <span className="min-w-0 break-words pt-1 text-[11px] font-semibold text-stone-500">
                      #{idx + 1} • {prop.code}
                      {prop.distanceMeters !== undefined
                        ? ` • Cách ${formatDistance(prop.distanceMeters)}`
                        : ` • ${prop.district}`}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSaved(prop.id, {
                          code: prop.code,
                          slug: prop.slug,
                          title: prop.title,
                          district: prop.district,
                          address: prop.address,
                          basePrice: prop.basePrice,
                          areaSqm: prop.areaSqm,
                          status: prop.status,
                          coverImage: prop.images[0],
                        });
                      }}
                      aria-label={isSaved ? `Bỏ lưu ${prop.title}` : `Lưu ${prop.title}`}
                      className="-mr-2 -mt-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-stone-400 transition-colors hover:bg-stone-100 hover:text-[#133829]"
                    >
                      <Heart className={`h-4 w-4 ${isSaved ? "fill-[#133829] text-[#133829]" : ""}`} />
                    </button>
                  </div>

                  <h3 className="line-clamp-2 break-words font-display text-[15px] font-bold leading-snug text-[#141414] sm:text-[16px]">
                    {prop.title}
                  </h3>

                  <p className="mt-1 flex items-center gap-1 text-[12px] text-stone-500">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-stone-400" aria-hidden="true" />
                    <span className="truncate">
                      {prop.address}, {prop.district}
                    </span>
                  </p>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-stone-500 sm:text-[12px]">
                      <span className="flex items-center gap-1">
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" /> {prop.areaSqm} m²
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" aria-hidden="true" /> {prop.maxOccupants} người
                      </span>
                    </div>

                    <div className="price-number text-right">
                      <span className="text-[16px] font-extrabold text-[#141414] sm:text-[18px]">
                        {formatVnd(prop.basePrice, true)}
                      </span>
                      <span className="text-[11.5px] text-stone-500"> / tháng</span>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}

          {revealedCount < rooms.length && (
            <div
              ref={loadMoreSentinelRef}
              onClick={onRevealMore}
              className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-stone-200 bg-stone-50/50 py-4 text-stone-500 transition-[border-color,color] duration-200 hover:border-stone-300 hover:text-stone-700"
            >
              <div className="flex items-center gap-2 text-[13px] font-semibold">
                <Mouse className="h-4 w-4 text-[#133829]" aria-hidden="true" />
                <span>Xem thêm {Math.min(4, rooms.length - revealedCount)} phòng tiếp theo</span>
                <ArrowDown className="h-4 w-4 text-[#133829]" aria-hidden="true" />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
