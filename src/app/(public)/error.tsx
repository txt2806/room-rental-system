"use client";

import Link from "next/link";
import { AlertTriangle, Home, Map, RotateCcw } from "lucide-react";

export default function PublicErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="container-shell py-16 md:py-24">
      <div className="mx-auto max-w-xl rounded-[28px] border border-[#E6E3DC] bg-white p-8 text-center shadow-[0_24px_70px_-32px_rgba(22,27,25,0.16)] md:p-10">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-50 text-amber-800">
          <AlertTriangle className="h-7 w-7" aria-hidden="true" />
        </div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.12em] text-amber-800">
          Tạm thời gián đoạn dữ liệu (503)
        </p>
        <h1 className="display-title mt-2 text-2xl font-bold text-[#161B19] sm:text-3xl">
          Hệ thống đang tạm thời không đọc được dữ liệu phòng
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#59635F] sm:text-base">
          Đây là sự cố kết nối máy chủ tạm thời — không phải trang phòng đã bị xóa. Vui lòng thử tải lại sau vài giây
          hoặc quay lại trang chủ.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#161B19] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Thử tải lại
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E6E3DC] bg-[#F8F7F4] px-5 text-sm font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            Về trang chủ
          </Link>
          <Link
            href="/map"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E6E3DC] bg-white px-5 text-sm font-semibold text-[#161B19] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
          >
            <Map className="h-4 w-4 text-[#1B5E4B]" aria-hidden="true" />
            Mở bản đồ
          </Link>
        </div>
      </div>
    </main>
  );
}
