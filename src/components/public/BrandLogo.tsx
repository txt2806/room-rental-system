import Image from "next/image";
import Link from "next/link";

export function BrandLogo({ compact = false, glass = false }: { compact?: boolean; glass?: boolean }) {
  return (
    <Link
      href="/"
      className={`flex min-h-11 shrink-0 items-center gap-1 rounded-full focus-visible:outline-offset-4 min-[360px]:gap-2 sm:gap-2.5 ${
        glass ? "liquid-glass-pill py-1 pl-1 pr-2 min-[360px]:pr-2.5 sm:pl-1.5 sm:pr-4" : "rounded-xl"
      }`}
      aria-label="HT Apartment — Trang chủ"
    >
      <span
        className={`relative block shrink-0 overflow-hidden ${
          glass
            ? "h-7 w-7 rounded-full bg-white/85 shadow-inner min-[360px]:h-8 min-[360px]:w-8 sm:h-9 sm:w-9"
            : "h-10 w-11 rounded-xl bg-white sm:h-11 sm:w-12"
        }`}
      >
        <Image src="/img.png" alt="" fill sizes="48px" className="object-contain p-1" />
      </span>
      {!compact && (
        <span className="whitespace-nowrap font-display text-[11.5px] font-bold leading-none tracking-[-0.03em] text-[#161B19] min-[360px]:text-[13.5px] sm:text-[16px]">
          HT <span className="text-[#1B5E4B]">Apartment</span>
        </span>
      )}
    </Link>
  );
}
