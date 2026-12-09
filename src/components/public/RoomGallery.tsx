"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Images, MapPin, Play, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Room } from "@/lib/types";

export function RoomGallery({
  room,
  initialCover,
}: {
  room: Pick<Room, "title" | "images" | "videoUrl">;
  initialCover?: ReactNode;
}) {
  const images = room.images.length > 0 ? room.images : ["/img.png"];
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchStartX = useRef<number | null>(null);

  const prevImage = () => setActive((value) => (value - 1 + images.length) % images.length);
  const nextImage = () => setActive((value) => (value + 1) % images.length);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "ArrowRight") setActive((value) => (value + 1) % images.length);
      if (event.key === "ArrowLeft") setActive((value) => (value - 1 + images.length) % images.length);
      if (event.key === "Tab") trapFocus(event, dialogRef.current);
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = oldOverflow;
      previous?.focus();
    };
  }, [open, images.length]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || images.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    if (delta > 42) prevImage();
    else if (delta < -42) nextImage();
    touchStartX.current = null;
  };

  const safeIdx = active % images.length;

  return (
    <>
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative h-[330px] overflow-hidden rounded-[22px] bg-stone-800 sm:h-[460px] sm:rounded-[28px] md:min-h-[620px] md:rounded-[34px]"
      >
        {/* Ảnh bìa đầu tiên render 100% từ Server Component qua initialCover để LCP độc lập hoàn toàn với Client hydration */}
        <div className="absolute inset-0">
          {safeIdx === 0 && initialCover ? (
            initialCover
          ) : (
            <Image
              key={`${images[safeIdx]}-${safeIdx}`}
              src={images[safeIdx]}
              alt={`${room.title}, ảnh ${safeIdx + 1}`}
              fill
              sizes="(max-width: 640px) 92vw, (max-width: 1400px) 90vw, 1320px"
              quality={72}
              className="object-cover transition-opacity duration-200"
            />
          )}
        </div>

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/20" />

        {/* Đếm ảnh gọn phía trên phải trên Mobile (hoặc Desktop khi > 4 ảnh) */}
        {images.length > 1 && (
          <div
            className={`absolute right-3.5 top-3.5 z-10 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md ${
              images.length > 4 ? "" : "md:hidden"
            }`}
          >
            {safeIdx + 1} / {images.length}
          </div>
        )}

        {/* Nút chuyển ảnh Trước / Sau thân thiện trên Mobile, và hiển thị thêm trên Desktop khi phòng có > 4 ảnh */}
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={prevImage}
              aria-label="Ảnh trước"
              className={`liquid-glass-pill absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-[#161B19] ${
                images.length > 4 ? "left-3 md:left-[164px]" : "left-3 md:hidden"
              }`}
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={nextImage}
              aria-label="Ảnh tiếp theo"
              className={`liquid-glass-pill absolute right-3 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-[#161B19] ${
                images.length > 4 ? "md:right-5" : "md:hidden"
              }`}
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}

        {/* 4 thumbnail dọc bên trái trên Desktop */}
        <div className="absolute left-5 top-1/2 z-10 hidden -translate-y-1/2 flex-col gap-3 md:flex">
          {images.slice(0, 4).map((src, index) => (
            <button
              key={`${src}-${index}`}
              type="button"
              onClick={() => setActive(index)}
              className={`relative h-24 w-32 overflow-hidden rounded-2xl border-2 transition-[transform,opacity,border-color] duration-200 ${
                safeIdx === index ? "scale-[1.03] border-white shadow-lg" : "border-white/50 opacity-85 hover:opacity-100"
              }`}
              aria-label={`Xem ảnh ${index + 1}`}
            >
              <Image src={src} alt="" fill sizes="128px" className="object-cover" />
            </button>
          ))}
        </div>

        {/* Thanh hành động Liquid Glass ở đáy ảnh — vùng chạm tối thiểu 44px */}
        <div className="absolute inset-x-3 bottom-4 z-10 flex flex-wrap justify-center gap-2 sm:inset-x-4 sm:bottom-5">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="liquid-glass-pill inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-semibold text-[#161B19] sm:px-4 sm:text-sm"
          >
            <Images className="mr-1.5 h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
            Tất cả ảnh ({images.length})
          </button>
          {room.videoUrl && (
            <a
              href={room.videoUrl}
              target="_blank"
              rel="noreferrer"
              className="liquid-glass-pill inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-semibold text-[#161B19] sm:px-4 sm:text-sm"
            >
              <Play className="mr-1.5 h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
              Video
            </a>
          )}
          <a
            href="#location"
            className="liquid-glass-pill inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-semibold text-[#161B19] sm:px-4 sm:text-sm"
          >
            <MapPin className="mr-1.5 h-4 w-4 shrink-0 text-[#1B5E4B]" aria-hidden="true" />
            Vị trí
          </a>
        </div>
      </div>

      {/* Fullscreen Lightbox hỗ trợ vuốt + nút chuyển ảnh */}
      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Bộ sưu tập ảnh phòng"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="fixed inset-0 z-[940] flex flex-col justify-between bg-black/95 p-4 md:p-10"
        >
            <div className="flex items-center justify-between text-white">
              <span className="rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold">
                {safeIdx + 1} / {images.length}
              </span>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                className="grid h-11 w-11 place-items-center rounded-full bg-white text-black"
                aria-label="Đóng bộ ảnh"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative my-3 flex-1">
              <Image
                src={images[safeIdx]}
                alt={`${room.title}, ảnh ${safeIdx + 1}`}
                fill
                sizes="100vw"
                className="object-contain"
              />
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={prevImage}
                    aria-label="Ảnh trước"
                    className="absolute left-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/20 text-white backdrop-blur-md hover:bg-white/30"
                  >
                    <ChevronLeft className="h-6 w-6" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={nextImage}
                    aria-label="Ảnh tiếp theo"
                    className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/20 text-white backdrop-blur-md hover:bg-white/30"
                  >
                    <ChevronRight className="h-6 w-6" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            <div className="scrollbar-none mx-auto flex max-w-4xl justify-center gap-2 overflow-x-auto pb-[var(--safe-bottom)]">
              {images.map((src, index) => (
                <button
                  key={`${src}-lb-${index}`}
                  type="button"
                  onClick={() => setActive(index)}
                  className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 sm:h-16 sm:w-24 ${
                    safeIdx === index ? "border-white" : "border-transparent opacity-55"
                  }`}
                  aria-label={`Mở ảnh ${index + 1}`}
                >
                  <Image src={src} alt="" fill sizes="96px" className="object-cover" />
                </button>
              ))}
            </div>
        </div>
      )}
    </>
  );
}

function trapFocus(event: KeyboardEvent, container: HTMLElement | null) {
  if (!container) return;
  const items = Array.from(
    container.querySelectorAll<HTMLElement>(
      "button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
    ),
  ).filter((item) => !item.hasAttribute("disabled"));
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
