"use client";

import type { Room } from "@/lib/types";
import { formatVnd } from "@/lib/format";
import { ContactLinks, type ContactRoomSlice, type ContactSettingsSlice } from "./ContactLinks";

export function StickyMobileContact({
  settings,
  room,
}: {
  settings: ContactSettingsSlice;
  room: ContactRoomSlice & Pick<Room, "basePrice">;
}) {
  return (
    <div
      data-sticky-mobile-contact="true"
      className="header-liquid-glass fixed inset-x-0 bottom-0 z-40 border-b-0 border-t border-white/80 px-3 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] sm:px-4 lg:hidden"
    >
      <div className="mx-auto flex max-w-[760px] items-center justify-between gap-3">
        <div className="min-w-0 shrink-0">
          <p className="text-[11px] font-semibold text-[#1B5E4B]">{room.code}</p>
          <p className="price-number text-base font-bold leading-tight text-[#161B19] sm:text-lg">
            {formatVnd(room.basePrice, true)}
            <span className="ml-0.5 text-xs font-medium text-[#59635F]">/tháng</span>
          </p>
        </div>
        <div className="min-w-0 flex-1 max-w-[360px]">
          <ContactLinks
            settings={settings}
            room={room}
            compact
            preferredDirection="up"
            label={`Liên hệ · ${room.code}`}
          />
        </div>
      </div>
    </div>
  );
}
