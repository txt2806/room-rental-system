"use client";

import { createPortal } from "react-dom";
import { MessageCircle, Phone, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Room, SiteSettings } from "@/lib/types";
import { contactMessage } from "@/lib/format";

function track(roomId: string | undefined, channel: string) {
  void fetch("/api/contact-events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ roomId, channel }),
    keepalive: true,
  }).catch(() => undefined);
}

function sanitizePhone(value: string) {
  return value.replace(/[^+\d]/g, "");
}

function sanitizeZaloDigits(value: string) {
  return value.replace(/\D/g, "");
}

// Icon tối giản chuẩn Zalo
function ZaloIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.75C6.89 2.75 2.75 6.46 2.75 11.04C2.75 13.62 4.07 15.92 6.13 17.44L5.26 20.88C5.19 21.15 5.47 21.38 5.72 21.25L9.36 19.35C10.2 19.56 11.09 19.67 12 19.67C17.11 19.67 21.25 15.96 21.25 11.38C21.25 6.8 17.11 2.75 12 2.75Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 8.8H15.2L8.8 14.4H15.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Icon tối giản chuẩn Facebook Messenger (bong bóng tia sét)
function MessengerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.75C6.82 2.75 2.75 6.53 2.75 11.42C2.75 14.08 3.99 16.45 5.95 18.02V21.25L9.06 19.54C9.99 19.8 10.97 19.94 12 19.94C17.18 19.94 21.25 16.16 21.25 11.27C21.25 6.38 17.18 2.75 12 2.75Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M7.6 13.45L10.75 9.95L12.75 11.85L16.35 9.95L13.15 13.45L11.2 11.55L7.6 13.45Z"
        fill="currentColor"
      />
    </svg>
  );
}

type ContactChannelItem = {
  id: "phone" | "zalo" | "messenger";
  label: string;
  ariaLabel: string;
  title: string;
  bgClass: string;
  shadowClass: string;
  href: string;
  external: boolean;
  onClick: () => void;
};

type AnchorState = {
  centerX: number;
  anchorY: number;
  direction: "up" | "down";
};

// Ngưỡng bề rộng đủ để tách trực tiếp thành 3 nút icon + nút đóng tại chỗ trên Desktop
const SPLIT_MIN_WIDTH_PX = 215;

export type ContactSettingsSlice = Pick<SiteSettings, "brandName" | "phone" | "zalo" | "messenger">;
export type ContactRoomSlice = Pick<Room, "id" | "code" | "slug" | "title"> & {
  status?: Room["status"];
};

export function ContactLinks({
  settings,
  room,
  compact = false,
  label,
  preferredDirection = "auto",
  variant = "auto",
  buttonClassName,
}: {
  settings: ContactSettingsSlice;
  room?: ContactRoomSlice;
  compact?: boolean;
  label?: string;
  preferredDirection?: "auto" | "up" | "down";
  variant?: "auto" | "radial" | "split";
  buttonClassName?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeMode, setActiveMode] = useState<"closed" | "split" | "radial">("closed");
  const [splitShowLabels, setSplitShowLabels] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [anchor, setAnchor] = useState<AnchorState | null>(null);
  const [inlineNotice, setInlineNotice] = useState<{ tone: "success" | "info"; text: string } | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const showInlineNotice = useCallback((tone: "success" | "info", text: string) => {
    setInlineNotice({ tone, text });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setInlineNotice(null), 6000);
  }, []);

  const zaloDigits = sanitizeZaloDigits(settings.zalo);
  const phoneDigits = sanitizePhone(settings.phone);
  // Chặn Open Redirect / Phishing path injection (CWE-601): chỉ chấp nhận username Facebook hợp lệ
  const rawMessengerHandle = settings.messenger
    .trim()
    .replace(/^https?:\/\/(www\.)?(m\.me\/|facebook\.com\/)/i, "")
    .split(/[/?#]/)[0]
    ?.trim();
  const messengerName =
    rawMessengerHandle && /^[A-Za-z0-9._-]{2,80}$/.test(rawMessengerHandle) ? rawMessengerHandle : "";

  const computeAnchor = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 96;
    const centerX = Math.max(margin, Math.min(rect.left + rect.width / 2, vw - margin));
    const spaceAbove = rect.top;
    const spaceBelow = vh - rect.bottom;

    let direction: "up" | "down";
    if (preferredDirection === "up" && spaceAbove >= 96) {
      direction = "up";
    } else if (preferredDirection === "down" && spaceBelow >= 96) {
      direction = "down";
    } else if (spaceAbove < 118) {
      direction = "down";
    } else if (spaceBelow < 118) {
      direction = "up";
    } else {
      direction = rect.top < vh * 0.46 ? "down" : "up";
    }

    const anchorY = direction === "up" ? rect.top - 8 : rect.bottom + 8;
    setAnchor({ centerX, anchorY, direction });
  }, [preferredDirection]);

  useEffect(() => {
    if (activeMode === "closed") return;
    if (activeMode === "radial") {
      computeAnchor();
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveMode("closed");
    };
    const onPointerDownOutside = (event: MouseEvent) => {
      if (activeMode === "split" && containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setActiveMode("closed");
      }
    };
    const onScrollOrResize = () => {
      if (activeMode === "radial") setActiveMode("closed");
    };
    window.addEventListener("keydown", onKeyDown);
    if (activeMode === "split") {
      document.addEventListener("mousedown", onPointerDownOutside);
    } else {
      window.addEventListener("scroll", onScrollOrResize, { passive: true, capture: true });
      window.addEventListener("resize", onScrollOrResize);
    }
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDownOutside);
      window.removeEventListener("scroll", onScrollOrResize, { capture: true });
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [activeMode, computeAnchor]);

  const copyRoomMessage = async () => {
    const brand = settings.brandName || "HT Apartment";
    const roomUrl =
      room && typeof location !== "undefined"
        ? `${location.origin}/rooms/${room.slug}`
        : typeof location !== "undefined"
          ? location.href
          : "";
    const message = room
      ? `${contactMessage(room, brand)} ${roomUrl}`.trim()
      : `Chào ${brand}, mình muốn được tư vấn tìm phòng ạ.`;
    try {
      if (!navigator.clipboard?.writeText) return false;
      await navigator.clipboard.writeText(message);
      return true;
    } catch {
      return false;
    }
  };

  const handleMessageChannelClick = (channel: "zalo" | "messenger") => {
    setActiveMode("closed");
    track(room?.id, channel);
    void copyRoomMessage().then((copied) => {
      if (copied) {
        const msg = room
          ? `Đã sao chép mã ${room.code}. Hãy dán vào tin nhắn.`
          : "Đã sao chép lời nhắn tư vấn. Hãy dán vào tin nhắn.";
        showInlineNotice("success", msg);
        toast.success(msg);
      } else {
        const msg = room
          ? `Không tự sao chép được. Hãy gửi mã phòng ${room.code} khi nhắn tin.`
          : "Hãy nhắn khu vực và mức giá bạn cần tìm cho người phụ trách.";
        showInlineNotice("info", msg);
        toast.info(msg);
      }
    });
  };

  const channels: ContactChannelItem[] = [];
  if (phoneDigits) {
    channels.push({
      id: "phone",
      label: "Gọi",
      ariaLabel: room ? `Gọi điện hỏi phòng ${room.code}` : `Gọi điện ${settings.phone}`,
      title: `Gọi ${settings.phone}`,
      bgClass: "bg-[#1B5E4B] text-white hover:bg-[#144b3b]",
      shadowClass: "shadow-[0_10px_24px_-6px_rgba(27,94,75,0.44)]",
      href: `tel:${phoneDigits}`,
      external: false,
      onClick: () => {
        track(room?.id, "phone");
        setActiveMode("closed");
      },
    });
  }
  if (zaloDigits) {
    channels.push({
      id: "zalo",
      label: "Zalo",
      ariaLabel: room ? `Nhắn Zalo hỏi phòng ${room.code}` : "Nhắn Zalo trực tiếp",
      title: "Zalo",
      bgClass: "bg-[#0068FF] text-white hover:bg-[#0055d4]",
      shadowClass: "shadow-[0_10px_24px_-6px_rgba(0,104,255,0.42)]",
      href: `https://zalo.me/${zaloDigits}`,
      external: true,
      onClick: () => handleMessageChannelClick("zalo"),
    });
  }
  if (messengerName) {
    channels.push({
      id: "messenger",
      label: "Messenger",
      ariaLabel: room ? `Nhắn Facebook Messenger hỏi phòng ${room.code}` : "Nhắn Facebook Messenger",
      title: "Facebook Messenger",
      bgClass: "bg-gradient-to-br from-[#0084FF] via-[#5E4BFF] to-[#A334FA] text-white hover:brightness-110",
      shadowClass: "shadow-[0_10px_24px_-6px_rgba(94,75,255,0.42)]",
      href: `https://m.me/${messengerName}`,
      external: true,
      onClick: () => handleMessageChannelClick("messenger"),
    });
  }

  if (channels.length === 0) {
    if (buttonClassName) {
      return null;
    }
    return (
      <p className="rounded-xl bg-[#EAF4F0] p-3.5 text-sm font-medium text-[#161B19]">
        Thông tin liên hệ đang được chủ website cập nhật.
      </p>
    );
  }

  const handleToggle = () => {
    if (activeMode !== "closed") {
      setActiveMode("closed");
      return;
    }

    const width = triggerRef.current?.getBoundingClientRect().width ?? 0;

    if (variant === "split") {
      setSplitShowLabels(width >= 330);
      setActiveMode("split");
      return;
    }

    if (variant === "radial") {
      computeAnchor();
      setActiveMode("radial");
      return;
    }

    if (width >= SPLIT_MIN_WIDTH_PX) {
      setSplitShowLabels(width >= 330);
      setActiveMode("split");
    } else {
      computeAnchor();
      setActiveMode("radial");
    }
  };

  const getRadialOffset = (index: number, total: number, dir: "up" | "down") => {
    const sign = dir === "up" ? -1 : 1;
    if (total === 1) return { x: 0, y: sign * 52 };
    if (total === 2) {
      return { x: index === 0 ? -38 : 38, y: sign * 50 };
    }
    if (index === 0) return { x: -64, y: sign * 40 };
    if (index === 1) return { x: 0, y: sign * 60 };
    return { x: 64, y: sign * 40 };
  };

  const renderChannelIcon = (id: ContactChannelItem["id"], sizeClass = "h-5 w-5") =>
    id === "phone" ? (
      <Phone className={`${sizeClass} shrink-0`} aria-hidden="true" />
    ) : id === "zalo" ? (
      <ZaloIcon className={`${sizeClass} shrink-0`} />
    ) : (
      <MessengerIcon className={`${sizeClass} shrink-0`} />
    );

  const triggerText = label ?? (room ? `Liên hệ · ${room.code}` : "Liên hệ");
  const isRadialOpen = activeMode === "radial";
  const isSplitOpen = activeMode === "split";
  const heightClass = compact ? "min-h-11" : "min-h-12";

  const portalMenu =
    isRadialOpen && anchor ? (
      <div className="fixed inset-0 z-[950]" data-contact-radial="true" data-radial-direction={anchor.direction}>
        <button
          type="button"
          aria-label="Đóng kênh liên hệ"
          onClick={() => setActiveMode("closed")}
          className="fixed inset-0 cursor-default bg-[#161B19]/10 backdrop-blur-[1px]"
        />

        <div
          role="menu"
          aria-label="Chọn kênh liên hệ trực tiếp"
          style={{ left: anchor.centerX, top: anchor.anchorY }}
          className="pointer-events-none fixed z-[960]"
        >
          {channels.map((channel, index) => {
            const target = getRadialOffset(index, channels.length, anchor.direction);
            const sharedClass = `liquid-glass-orb animate-map-dropdown pointer-events-auto absolute -left-6 -top-6 grid h-12 w-12 place-items-center rounded-full transition-transform duration-200 hover:scale-110 active:scale-95 ${channel.bgClass} ${channel.shadowClass}`;
            const offsetStyle = { transform: `translate3d(${target.x}px, ${target.y}px, 0)` };

            return (
              <a
                key={channel.id}
                href={channel.href}
                target={channel.external ? "_blank" : undefined}
                rel={channel.external ? "noopener noreferrer" : undefined}
                role="menuitem"
                aria-label={channel.ariaLabel}
                title={channel.title}
                data-contact-channel={channel.id}
                onClick={channel.onClick}
                style={offsetStyle}
                className={sharedClass}
              >
                {renderChannelIcon(channel.id)}
              </a>
            );
          })}
        </div>
      </div>
    ) : null;

  const toggleControl = (
    <div className={buttonClassName ? "relative inline-block" : "relative w-full"}>
      {isSplitOpen ? (
        <div
          role="menu"
          data-contact-split="true"
          aria-label="Chọn kênh liên hệ trực tiếp"
          className={`animate-map-dropdown flex w-full items-center gap-2 ${heightClass}`}
        >
          {channels.map((channel) => {
            const pillClass = `liquid-glass-orb flex flex-1 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-transform duration-200 hover:-translate-y-0.5 hover:scale-[1.03] active:scale-95 sm:text-[13px] ${heightClass} ${channel.bgClass} ${channel.shadowClass}`;

            return (
              <a
                key={channel.id}
                href={channel.href}
                target={channel.external ? "_blank" : undefined}
                rel={channel.external ? "noopener noreferrer" : undefined}
                role="menuitem"
                aria-label={channel.ariaLabel}
                title={channel.title}
                data-contact-channel={channel.id}
                onClick={channel.onClick}
                className={pillClass}
              >
                {renderChannelIcon(channel.id, splitShowLabels ? "h-4 w-4" : "h-5 w-5")}
                {splitShowLabels && <span className="whitespace-nowrap">{channel.label}</span>}
              </a>
            );
          })}

          <button
            type="button"
            aria-label="Thu gọn kênh liên hệ"
            title="Đóng"
            onClick={() => setActiveMode("closed")}
            className={`liquid-glass-pill grid shrink-0 place-items-center rounded-full text-[#161B19] transition-transform active:scale-90 ${
              compact ? "h-11 w-11" : "h-12 w-12"
            }`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          data-contact-trigger="true"
          aria-expanded={activeMode !== "closed"}
          aria-haspopup="menu"
          onClick={handleToggle}
          className={
            buttonClassName ??
            `inline-flex w-full items-center justify-center gap-2 rounded-full font-semibold text-white transition-[background-color,box-shadow,transform] duration-200 active:scale-[0.97] ${
              isRadialOpen
                ? "bg-[#1B5E4B] shadow-[0_12px_28px_-8px_rgba(27,94,75,0.5)]"
                : "bg-[#161B19] shadow-[0_12px_28px_-10px_rgba(22,27,25,0.45)] hover:bg-[#1B5E4B]"
            } ${compact ? "min-h-11 px-4 text-sm sm:px-5" : "min-h-12 px-6 text-sm md:text-base"}`
          }
        >
          <span
            className={`inline-flex items-center justify-center transition-transform duration-200 ${
              isRadialOpen ? "rotate-90" : ""
            }`}
          >
            {isRadialOpen ? (
              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
          </span>
          <span className="whitespace-nowrap">{triggerText}</span>
        </button>
      )}
    </div>
  );

  return (
    <div ref={containerRef} className={buttonClassName ? "relative inline-block" : "relative w-full"}>
      {toggleControl}

      {inlineNotice && !buttonClassName && (
        <p
          role="status"
          aria-live="polite"
          data-contact-notice="true"
          className={`mt-2 rounded-xl px-3 py-2 text-xs font-medium leading-5 ${
            inlineNotice.tone === "success"
              ? "border border-[#1B5E4B]/20 bg-[#EAF4F0] text-[#133829]"
              : "border border-amber-300/60 bg-amber-50 text-amber-950"
          }`}
        >
          {inlineNotice.text}
        </p>
      )}

      {mounted && createPortal(portalMenu, document.body)}
    </div>
  );
}
