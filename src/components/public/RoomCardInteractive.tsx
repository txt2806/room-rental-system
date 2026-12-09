"use client";

import { Heart } from "lucide-react";
import type { RoomStatus } from "@/lib/types";
import { useSavedRooms } from "./SavedProvider";

export function RoomSaveButton({
  roomId,
  roomTitle,
  roomCode,
  slug,
  district,
  address,
  basePrice,
  areaSqm,
  status,
  coverImage,
}: {
  roomId: string;
  roomTitle: string;
  roomCode?: string;
  slug?: string;
  district?: string;
  address?: string;
  basePrice?: number;
  areaSqm?: number;
  status?: RoomStatus;
  coverImage?: string;
}) {
  const { savedIds, toggleSaved } = useSavedRooms();
  const saved = savedIds.includes(roomId);

  const handleToggle = () => {
    const snapshot =
      slug && district && typeof basePrice === "number"
        ? {
            code: roomCode || "",
            slug,
            title: roomTitle,
            district,
            address,
            basePrice,
            areaSqm,
            status,
            coverImage,
          }
        : undefined;
    toggleSaved(roomId, snapshot);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={saved ? `Bỏ lưu ${roomTitle}` : `Lưu ${roomTitle}`}
      aria-pressed={saved}
      className="grid h-11 w-11 place-items-center rounded-full bg-white/95 text-stone-900 shadow-sm transition-transform hover:scale-105 active:scale-90"
    >
      <Heart className={`h-5 w-5 transition-colors ${saved ? "fill-[#1B5E4B] text-[#1B5E4B]" : ""}`} aria-hidden="true" />
    </button>
  );
}
