import Image from "next/image";
import Link from "next/link";
import { MapPin, Maximize2, Users } from "lucide-react";
import type { Room } from "@/lib/types";
import { estimatedMonthly, feeUnit, formatVnd } from "@/lib/format";
import { RoomSaveButton } from "./RoomCardInteractive";

// Server Component thuần: Toàn bộ thẻ <article>, Heading <h3>, ảnh, địa chỉ, giá và chi phí được render SSR 100%
export function RoomCard({
  room,
  priority = false,
  fetchPriority,
}: {
  room: Room;
  priority?: boolean;
  fetchPriority?: "high" | "low" | "auto";
}) {
  const estimate = estimatedMonthly(room);
  const cover = room.images[0];
  const electricityFee = room.fees.find((fee) => fee.label.toLocaleLowerCase("vi").includes("điện"));
  const electricityText = !electricityFee
    ? "Điện cần xác nhận"
    : electricityFee.included
      ? "Đã bao gồm điện"
      : electricityFee.amount !== null
        ? `Điện ${formatVnd(electricityFee.amount)}${feeUnit(electricityFee)}`
        : "Điện cần xác nhận";

  const statusText =
    room.status === "AVAILABLE" ? "Còn trống" : room.status === "SOON" ? "Sắp trống" : "Đã thuê";

  return (
    <article
      aria-label={`${room.title} tại ${room.district}, giá ${formatVnd(room.basePrice, true)} mỗi tháng`}
      className="group relative"
    >
      <div className="room-card-image relative aspect-[4/3.6] overflow-hidden rounded-[22px] bg-stone-200 shadow-[0_14px_34px_-20px_rgba(22,27,25,0.28)] transition-shadow duration-300 group-hover:shadow-[0_22px_48px_-20px_rgba(22,27,25,0.34)] sm:aspect-[4/5] sm:rounded-[24px]">
        {cover ? (
          <Image
            src={cover}
            alt={`${room.title} — ${room.district}`}
            fill
            sizes="(max-width: 640px) 360px, (max-width: 1024px) 46vw, 300px"
            quality={64}
            className="object-cover transition-transform duration-500 group-hover:scale-[1.035]"
            priority={priority}
            fetchPriority={fetchPriority}
          />
        ) : (
          <div className="grid h-full w-full place-items-center bg-stone-200 text-xs font-medium text-stone-500">
            {room.code}
          </div>
        )}

        {/* Link bao phủ toàn bộ ảnh với z-20 để luôn bấm được 100% */}
        <Link
          href={`/rooms/${room.slug}`}
          className="absolute inset-0 z-20 cursor-pointer"
          aria-label={`Xem chi tiết phòng ${room.title} (${room.code})`}
        />

        {/* Thanh badge phía trên: pointer-events-none để không chặn click vào ảnh, chỉ nút tim bắt click */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between p-3">
          <span
            className={`rounded-full px-3 py-1.5 text-xs font-semibold text-white shadow-sm backdrop-blur-sm ${
              room.status === "AVAILABLE"
                ? "bg-[#1B5E4B]/95"
                : room.status === "SOON"
                  ? "bg-amber-800/95"
                  : "bg-[#161B19]/85"
            }`}
          >
            {statusText}
          </span>
          <div className="pointer-events-auto">
            <RoomSaveButton
              roomId={room.id}
              roomTitle={room.title}
              roomCode={room.code}
              slug={room.slug}
              district={room.district}
              address={room.address}
              basePrice={room.basePrice}
              areaSqm={room.areaSqm}
              status={room.status}
              coverImage={cover}
            />
          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-4 text-white sm:p-5">
          <div className="mb-1.5 flex items-center gap-3 text-xs font-medium text-white/90">
            <span className="flex items-center gap-1">
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">Diện tích </span>
              {room.areaSqm} m²
            </span>
            <span className="flex items-center gap-1">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">Sức chứa </span>
              Tối đa {room.maxOccupants} người
            </span>
          </div>
          <h3 className="font-display text-lg font-bold leading-snug tracking-[-0.025em] sm:text-xl">{room.title}</h3>
          <p className="mt-1 flex items-center gap-1 text-xs text-white/85">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">Khu vực </span>
            {room.district}
          </p>
          <p className="price-number mt-2.5 text-xl font-bold sm:text-2xl">
            <span className="sr-only">Giá thuê </span>
            {formatVnd(room.basePrice, true)}
            <span className="ml-1 text-xs font-medium text-white/80">/tháng</span>
          </p>
        </div>
      </div>

      {/* Phần chữ dưới ảnh cũng bấm trực tiếp sang trang chi tiết phòng */}
      <Link
        href={`/rooms/${room.slug}`}
        className="block rounded-xl px-1 pt-3 text-xs text-[#59635F] transition-colors hover:text-[#161B19]"
      >
        <p className="truncate font-medium text-[#161B19]">
          <span className="font-semibold text-[#1B5E4B]">{room.code}</span> · {electricityText}
        </p>
        <p className="mt-1 truncate text-[11.5px] text-[#59635F]">
          Ước tính từ {formatVnd(estimate.total, true)}/th
          {!estimate.complete || room.fees.length === 0 ? " (chưa gồm phí XN)" : ""} ·{" "}
          {room.amenities.slice(0, 2).join(", ") || room.address}
        </p>
      </Link>
    </article>
  );
}
