"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, LayoutGrid, Map, Menu, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ScrollProgressBar } from "@/components/motion/ScrollProgressBar";
import { BrandLogo } from "./BrandLogo";
import { ContactLinks, type ContactSettingsSlice } from "./ContactLinks";
import { useSavedRooms } from "./SavedProvider";

const NAV_LINKS = [
  { href: "/", label: "Khám phá" },
  { href: "/rooms", label: "Danh sách phòng" },
  { href: "/map", label: "Bản đồ" },
  { href: "/#about", label: "Về chúng tôi" },
] as const;

type PillRect = { left: number; width: number; ready: boolean };

export function Header({ settings }: { settings: ContactSettingsSlice }) {
  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [aboutInView, setAboutInView] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);
  const [activePill, setActivePill] = useState<PillRect>({ left: 0, width: 0, ready: false });
  const [hoverPill, setHoverPill] = useState<PillRect & { visible: boolean }>({
    left: 0,
    width: 0,
    ready: false,
    visible: false,
  });
  const [animatePill, setAnimatePill] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { savedCount, openSaved } = useSavedRooms();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Xóa trạng thái bấm tạm (optimistic) ngay khi Next.js chuyển xong route
  useEffect(() => {
    setPendingHref(null);
    if (pathname !== "/") {
      setAboutInView(false);
    } else if (typeof window !== "undefined" && window.location.hash === "#about") {
      setAboutInView(true);
    }
  }, [pathname]);

  // Theo dõi mục #about trên trang chủ để viên thuốc tự trượt sang "Về chúng tôi" khi cuộn tới
  useEffect(() => {
    if (pathname !== "/" || typeof IntersectionObserver === "undefined") {
      setAboutInView(false);
      return;
    }
    const aboutEl = document.getElementById("about");
    if (!aboutEl) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setAboutInView(entry.isIntersecting);
      },
      { rootMargin: "-30% 0px -45% 0px", threshold: 0.05 },
    );
    observer.observe(aboutEl);
    return () => observer.disconnect();
  }, [pathname]);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    };
  }, []);

  const routeActiveHref =
    pathname === "/"
      ? aboutInView
        ? "/#about"
        : "/"
      : pathname === "/rooms" || pathname.startsWith("/rooms/")
        ? "/rooms"
        : pathname === "/map"
          ? "/map"
          : null;

  const activeHref = pendingHref ?? routeActiveHref;

  const measureActivePill = useCallback(() => {
    if (!activeHref) {
      setActivePill((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const el = linkRefs.current[activeHref];
    if (!el || el.offsetWidth === 0) return;
    setActivePill({ left: el.offsetLeft, width: el.offsetWidth, ready: true });
  }, [activeHref]);

  useLayoutEffect(() => {
    measureActivePill();
    // Bật chuyển động trượt chỉ sau lần đo đầu tiên để không bị bay từ góc trái khi mới tải trang
    const raf = requestAnimationFrame(() => setAnimatePill(true));
    return () => cancelAnimationFrame(raf);
  }, [measureActivePill]);

  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl || typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measureActivePill);
      return () => window.removeEventListener("resize", measureActivePill);
    }
    const observer = new ResizeObserver(() => measureActivePill());
    observer.observe(navEl);
    // Đo lại sau khi font tải xong để độ rộng pill khớp từng pixel
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => measureActivePill());
    }
    return () => observer.disconnect();
  }, [measureActivePill]);

  useEffect(() => {
    if (!hoveredHref || hoveredHref === activeHref) {
      setHoverPill((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const el = linkRefs.current[hoveredHref];
    if (!el || el.offsetWidth === 0) return;
    setHoverPill({ left: el.offsetLeft, width: el.offsetWidth, ready: true, visible: true });
  }, [hoveredHref, activeHref]);

  const handleNavClick = (href: string) => {
    setPendingHref(href);
    if (href === "/#about") {
      setAboutInView(true);
    } else if (href === "/") {
      setAboutInView(false);
    }
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    // An toàn: tự giải phóng trạng thái tạm nếu người dùng bấm cùng route hoặc chuyển trang bị hủy
    pendingTimerRef.current = setTimeout(() => setPendingHref(null), 900);
  };

  return (
    <header
      className={`header-liquid-glass sticky top-0 z-[800] transition-shadow duration-300 ${
        scrolled ? "shadow-[0_16px_42px_-14px_rgba(22,27,25,0.18)]" : ""
      }`}
    >
      <div className="container-shell flex min-h-[60px] items-center justify-between gap-1.5 py-1 sm:min-h-[64px] sm:gap-3 lg:min-h-[74px] lg:gap-4 lg:py-0">
        {/* Brand Logo dạng Liquid Glass Pill */}
        <BrandLogo glass />

        {/* Center Nav dạng Liquid Glass Capsule + Sliding Active/Hover Pill mượt 120fps */}
        <nav
          ref={navRef}
          onMouseLeave={() => setHoveredHref(null)}
          className="liquid-glass-capsule relative hidden shrink-0 items-center gap-1 rounded-full p-1.5 lg:flex"
          aria-label="Điều hướng chính"
        >
          {/* Lớp highlight mờ lướt theo con trỏ khi rê qua các mục khác */}
          {hoverPill.ready && (
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${hoverPill.left}px, 0, 0)`,
                width: `${hoverPill.width}px`,
              }}
              className={`pointer-events-none absolute bottom-1.5 left-0 top-1.5 z-0 rounded-full bg-[#1B5E4B]/[0.09] transition-[transform,width,opacity] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-none ${
                hoverPill.visible ? "opacity-100" : "opacity-0"
              }`}
            />
          )}

          {/* Viên thuốc xanh ngọc trượt liên tục giữa các mục đang chọn */}
          {activePill.ready && (
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${activePill.left}px, 0, 0)`,
                width: `${activePill.width}px`,
              }}
              className={`liquid-glass-pill-active pointer-events-none absolute bottom-1.5 left-0 top-1.5 z-0 rounded-full will-change-transform motion-reduce:transition-none ${
                animatePill
                  ? "transition-[transform,width] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                  : ""
              }`}
            />
          )}

          {NAV_LINKS.map((link) => {
            const active = activeHref === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                ref={(el) => {
                  linkRefs.current[link.href] = el;
                }}
                onMouseEnter={() => setHoveredHref(link.href)}
                onFocus={() => setHoveredHref(link.href)}
                onBlur={() => setHoveredHref(null)}
                onClick={() => handleNavClick(link.href)}
                aria-current={active ? "page" : undefined}
                className={`relative z-10 inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-200 ${
                  active
                    ? `${activePill.ready ? "" : "liquid-glass-pill-active "}text-white`
                    : "text-[#2E3834] hover:text-[#161B19]"
                }`}
              >
                {link.href === "/rooms" && (
                  <LayoutGrid
                    className={`h-3.5 w-3.5 transition-colors duration-200 ${active ? "text-white" : "text-[#1B5E4B]"}`}
                    aria-hidden="true"
                  />
                )}
                {link.href === "/map" && (
                  <Map
                    className={`h-3.5 w-3.5 transition-colors duration-200 ${active ? "text-white" : "text-[#1B5E4B]"}`}
                    aria-hidden="true"
                  />
                )}
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Nhóm hành động bên phải — vùng chạm tối thiểu 44x44px */}
        <div className="flex min-w-0 shrink-0 items-center gap-1 min-[360px]:gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={openSaved}
            className="liquid-glass-pill inline-flex h-11 w-11 shrink-0 items-center justify-center gap-1 rounded-full px-1 text-xs font-semibold text-[#161B19] transition-transform active:scale-95 min-[360px]:w-auto min-[360px]:min-w-11 min-[360px]:gap-1.5 min-[360px]:px-3 sm:gap-2 sm:px-3.5 sm:text-sm"
          >
            <Heart
              className={`h-3.5 w-3.5 shrink-0 transition-colors min-[360px]:h-4 min-[360px]:w-4 ${savedCount > 0 ? "fill-[#1B5E4B] text-[#1B5E4B]" : "text-[#1B5E4B]"
                }`}
              aria-hidden="true"
            />
            <span className="sr-only md:not-sr-only">Đã lưu </span>
            <span className="price-number min-w-[0.75rem] text-center">{savedCount}</span>
            <span className="sr-only"> phòng</span>
          </button>

          {/* Nút Liên hệ gọn trên mọi màn hình: bấm vào bung 3 nút tròn xuống dưới (radial) */}
          <ContactLinks
            settings={settings}
            compact
            preferredDirection="down"
            label="Liên hệ"
            buttonClassName="liquid-glass-cta inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 text-xs font-semibold text-white max-[359px]:[&>span:first-child]:hidden min-[360px]:gap-1.5 min-[360px]:px-3.5 sm:px-5 sm:text-sm"
          />

          <button
            type="button"
            onClick={() => setMenu((value) => !value)}
            className="liquid-glass-pill grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#161B19] transition-transform active:scale-95 lg:hidden"
            aria-label={menu ? "Đóng menu" : "Mở menu"}
            aria-expanded={menu}
          >
            {menu ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      <ScrollProgressBar />

      {/* Mobile Menu Liquid Glass Dropdown */}
      {menu && (
        <div className="animate-map-dropdown container-shell pb-3 pt-2 lg:hidden">
          <nav
            className="liquid-glass-capsule grid grid-cols-1 gap-2 rounded-[24px] p-2.5 min-[340px]:grid-cols-2"
            aria-label="Điều hướng di động"
          >
            {NAV_LINKS.map((link) => {
              const active = activeHref === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => {
                    handleNavClick(link.href);
                    setMenu(false);
                  }}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-12 items-center justify-center gap-1.5 rounded-2xl px-3 text-center text-sm font-semibold transition-[color,background-color,transform] duration-200 active:scale-[0.98] ${active ? "liquid-glass-pill-active text-white" : "liquid-glass-pill text-[#161B19]"
                    }`}
                >
                  {link.href === "/rooms" && (
                    <LayoutGrid
                      className={`h-4 w-4 shrink-0 ${active ? "text-white" : "text-[#1B5E4B]"}`}
                      aria-hidden="true"
                    />
                  )}
                  {link.href === "/map" && (
                    <Map
                      className={`h-4 w-4 shrink-0 ${active ? "text-white" : "text-[#1B5E4B]"}`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{link.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      )}
    </header>
  );
}
