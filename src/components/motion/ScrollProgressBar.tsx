"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

// Thanh tiến trình cuộn 120fps: đo maxScroll bằng ResizeObserver (0 đọc scrollHeight trong sự kiện scroll -> 0 Forced Reflow)
export function ScrollProgressBar() {
  const pathname = usePathname();
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (pathname === "/map") return;
    let rafId: number | null = null;
    let maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

    const updateBar = () => {
      rafId = null;
      const el = barRef.current;
      if (!el) return;
      const progress = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      el.style.transform = `scaleX(${progress})`;
    };

    const refreshBounds = () => {
      maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (rafId === null) rafId = requestAnimationFrame(updateBar);
    };

    const onScroll = () => {
      if (rafId === null) rafId = requestAnimationFrame(updateBar);
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(refreshBounds);
      ro.observe(document.documentElement);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", refreshBounds, { passive: true });
    updateBar();

    return () => {
      ro?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", refreshBounds);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [pathname]);

  if (pathname === "/map") return null;

  return (
    <div
      ref={barRef}
      aria-hidden="true"
      style={{ transform: "scaleX(0)", transformOrigin: "0% 50%" }}
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#1B5E4B] will-change-transform"
    />
  );
}
