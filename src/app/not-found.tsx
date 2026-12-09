import Link from "next/link";
import { Search } from "lucide-react";

export default function NotFound() {
  return (
    <main id="main-content" className="container-shell grid min-h-[70dvh] place-items-center py-20 text-center">
      <div>
        <Search className="mx-auto h-10 w-10 text-stone-400" aria-hidden="true" />
        <h1 className="display-title mt-5 text-4xl font-bold sm:text-5xl">
          Trang hoặc phòng này không còn hiển thị.
        </h1>
        <p className="mx-auto mt-4 max-w-md leading-7 text-stone-600">
          Phòng có thể đã được thuê hoặc đường dẫn đã thay đổi. Bạn vẫn có thể xem các phòng đang công khai.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/rooms"
            className="inline-flex min-h-12 items-center rounded-full bg-[#141413] px-6 font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
          >
            Xem phòng đang có
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-12 items-center rounded-full border border-stone-300 bg-white px-6 font-semibold text-[#141413] transition-colors hover:border-[#1B5E4B] hover:text-[#1B5E4B]"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}
