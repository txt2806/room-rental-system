"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Box, MapPin, Maximize2, MessageCircle, Navigation, Share2, Users } from "lucide-react";
import { memo } from "react";
import { toast } from "sonner";
import type { SiteSettings } from "@/lib/types";
import { estimatedMonthly, formatVnd } from "@/lib/format";
import { ContactLinks } from "@/components/public/ContactLinks";
import { getElectricityShort, getStatusBadgeText, type NearbyRoom } from "./map-config";

export const RoomHeroContent = memo(function RoomHeroContent({
  room,
  settings,
  activeImageIdx,
  onChangeImageIdx,
  onBackToList,
  isOverlay = false,
}: {
  room: NearbyRoom;
  settings: SiteSettings;
  activeImageIdx: number;
  onChangeImageIdx?: (idx: number) => void;
  onBackToList?: () => void;
  isOverlay?: boolean;
}) {
  const safeIdx = room.images.length > 0 ? activeImageIdx % room.images.length : 0;
  const estimate = estimatedMonthly(room);
  const statusBadgeClass =
    room.status === "AVAILABLE"
      ? "bg-[#EAF4F0] text-[#1B5E4B]"
      : room.status === "SOON"
        ? "bg-amber-50 text-amber-800"
        : "bg-stone-100 text-stone-700";

  return (
    <>
      <div className="group relative h-[145px] shrink-0 overflow-hidden rounded-[18px] bg-stone-100 [@media(max-height:480px)]:h-[112px] lg:col-span-6 lg:h-auto lg:min-h-[300px] lg:rounded-[22px]">
        {room.images[safeIdx] && (
          <Image
            src={room.images[safeIdx]}
            alt={room.title}
            fill
            sizes="340px"
            className="object-cover transition-opacity duration-300"
          />
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/40 to-transparent" />
        <div className="absolute left-3 top-3 flex h-9 items-center justify-center rounded-full bg-white px-3 text-[12px] font-bold text-[#141414] shadow-md">
          {room.code}
        </div>
        <button
          type="button"
          tabIndex={isOverlay ? -1 : 0}
          onClick={() => onChangeImageIdx?.((safeIdx + 1) % Math.max(1, room.images.length))}
          title="Chuyển góc nhìn ảnh"
          aria-label="Chuyển góc nhìn ảnh"
          className="absolute right-3 top-3 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-[#141414] shadow-md transition-transform hover:scale-105"
        >
          <Box className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2">
          {room.images.map((_, dotIdx) => (
            <button
              key={dotIdx}
              type="button"
              tabIndex={isOverlay ? -1 : 0}
              onClick={() => onChangeImageIdx?.(dotIdx)}
              aria-label={`Xem ảnh ${dotIdx + 1}`}
              className={`cursor-pointer rounded-full transition-[transform,opacity,background-color] duration-200 ${
                safeIdx === dotIdx
                  ? "h-2.5 w-2.5 scale-110 border-2 border-white bg-transparent"
                  : "h-1.5 w-1.5 bg-white/80 hover:bg-white"
              }`}
            />
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-3.5 py-0.5 lg:col-span-6 lg:py-1 lg:pr-1">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 font-bold ${statusBadgeClass}`}>
              {getStatusBadgeText(room.status)}
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                tabIndex={isOverlay ? -1 : 0}
                onClick={() => onBackToList?.()}
                className="inline-flex min-h-11 cursor-pointer items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold text-[#1B5E4B] hover:bg-[#EAF4F0]"
              >
                Về danh sách
              </button>
              <button
                type="button"
                tabIndex={isOverlay ? -1 : 0}
                onClick={async () => {
                  const url = `${location.origin}/rooms/${room.slug}`;
                  try {
                    if (!navigator.clipboard?.writeText) {
                      toast.info(`Link phòng ${room.code}: ${url}`);
                      return;
                    }
                    await navigator.clipboard.writeText(url);
                    toast.success(`Đã sao chép link phòng ${room.code}`);
                  } catch {
                    toast.info(`Không tự sao chép được. Link phòng ${room.code}: ${url}`);
                  }
                }}
                className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 font-medium text-[#59635F] transition-colors hover:bg-stone-100 hover:text-[#161B19]"
              >
                <span>Chia sẻ</span>
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <h2 className="line-clamp-2 break-words font-display text-[19px] font-bold leading-snug tracking-tight text-[#161B19] sm:text-[21px]">
            {room.title}
          </h2>

          <div className="mt-1.5 flex items-start gap-1.5 text-[12px] text-[#59635F]">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
            <span className="min-w-0 break-words font-medium">
              {room.address}, {room.district}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-[#F8F7F4] px-3 py-2.5 text-[11.5px] font-semibold text-[#161B19]">
            <span className="flex shrink-0 items-center gap-1">
              <Maximize2 className="h-3.5 w-3.5 text-[#59635F]" aria-hidden="true" />
              {room.areaSqm} m²
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <Users className="h-3.5 w-3.5 text-[#59635F]" aria-hidden="true" />
              {room.maxOccupants} người
            </span>
            <span className="shrink-0">Cọc {room.depositMonths}th</span>
            <span className="shrink-0 text-[#1B5E4B]">{getElectricityShort(room)}</span>
          </div>

          <p className="mt-2.5 line-clamp-3 text-[12px] leading-relaxed text-[#59635F]">{room.description}</p>

          {/* Khối giá đẩy dịch lên ngay dưới mô tả */}
          <div className="mt-3 rounded-2xl border border-[#1B5E4B]/15 bg-[#EAF4F0]/70 px-3.5 py-2.5">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="text-[12px] font-medium text-[#59635F]">Giá thuê:</span>
              <span className="price-number break-words text-[20px] font-extrabold text-[#161B19] sm:text-[22px]">
                {formatVnd(room.basePrice, true)}
              </span>
              <span className="whitespace-nowrap text-[12px] font-medium text-[#59635F]">/ tháng</span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-[#59635F]">
              Ước tính từ{" "}
              <strong className="price-number font-semibold text-[#161B19]">
                {formatVnd(estimate.total, true)}
              </strong>
              /tháng{" "}
              {!estimate.complete
                ? "(chưa gồm phí cần xác nhận)"
                : "(điện, nước tham khảo)"}
            </p>
          </div>
        </div>

        {/* Lần lượt: 1. Chi tiết + Chỉ đường -> 2. Nút Liên hệ bung kênh trực tiếp */}
        <div className="mt-auto space-y-2 pb-1">
          <div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
            <Link
              href={`/rooms/${room.slug}`}
              tabIndex={isOverlay ? -1 : 0}
              className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[#E6E3DC] bg-white px-3 text-[13px] font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
            >
              <span>Chi tiết phòng</span>
              <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>

            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${room.latitude},${room.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={isOverlay ? -1 : 0}
              title="Mở chỉ đường & Street View trên Google Maps"
              className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[#1B5E4B]/20 bg-[#EAF4F0] px-3 text-[13px] font-semibold text-[#1B5E4B] transition-colors hover:bg-[#1B5E4B] hover:text-white"
            >
              <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Chỉ đường</span>
            </a>
          </div>

          <div className="flex items-center">
            {isOverlay ? (
              <div className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#161B19] text-[13px] font-semibold text-white shadow-sm">
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>Liên hệ · {room.code}</span>
              </div>
            ) : (
              <ContactLinks
                settings={settings}
                room={room}
                compact
                preferredDirection="up"
                label={`Liên hệ · ${room.code}`}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
});
