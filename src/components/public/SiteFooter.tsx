import Link from "next/link";
import { isPlaceholderServiceArea } from "@/lib/seo";
import type { SiteSettings } from "@/lib/types";
import { ContactLinks } from "./ContactLinks";

// Server Component Footer dùng chung cho Trang chủ (/), Danh sách phòng (/rooms) và Chi tiết phòng (/rooms/[slug])
export function SiteFooter({ settings }: { settings: SiteSettings }) {
  const brand = settings.brandName || "HT Apartment";
  const confirmedArea = isPlaceholderServiceArea(settings.serviceArea) ? "" : settings.serviceArea.trim();

  return (
    <footer className="mt-2 border-t border-[#E6E3DC] py-10 md:py-12">
      <div className="container-shell grid gap-10 md:grid-cols-[1.05fr_.95fr] md:gap-12">
        <div className="min-w-0">
          <p className="display-title text-[clamp(2.2rem,12vw,3.5rem)] font-semibold leading-none tracking-[-.04em] md:text-[7vw]">
            {brand}
          </p>
          <p className="mt-5 max-w-md text-sm leading-6 text-[#59635F]">
            Kênh môi giới phòng trọ công khai{confirmedArea ? ` tại ${confirmedArea}` : ""} dành cho sinh viên và người
            đi làm. Minh bạch giá thuê, đơn giá điện nước, ước tính chi phí tháng và liên hệ trực tiếp không cần tài
            khoản.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 text-sm sm:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] sm:gap-6">
          <div className="space-y-0.5">
            <p className="mb-2 font-semibold text-[#161B19]">Khám phá</p>
            <Link className="flex min-h-11 items-center text-[#59635F] transition-colors hover:text-[#1B5E4B]" href="/">
              Trang chủ
            </Link>
            <Link className="flex min-h-11 items-center text-[#59635F] transition-colors hover:text-[#1B5E4B]" href="/rooms">
              Danh sách phòng
            </Link>
            <Link className="flex min-h-11 items-center text-[#59635F] transition-colors hover:text-[#1B5E4B]" href="/map">
              Bản đồ phòng trọ
            </Link>
            <Link className="flex min-h-11 items-center text-[#59635F] transition-colors hover:text-[#1B5E4B]" href="/#market-overview">
              Bảng giá khu vực
            </Link>
            <Link className="flex min-h-11 items-center text-[#59635F] transition-colors hover:text-[#1B5E4B]" href="/llms.txt">
              Hồ sơ dữ liệu AI (llms.txt)
            </Link>
          </div>

          <div className="space-y-3">
            <p className="font-semibold text-[#161B19]">Liên hệ trực tiếp</p>
            <p className="text-xs leading-5 text-[#59635F]">
              Chọn nhanh kênh gọi điện, Zalo hoặc Messenger để trao đổi trực tiếp.
            </p>
            <div className="pt-1">
              <ContactLinks
                settings={{
                  brandName: settings.brandName,
                  phone: settings.phone,
                  zalo: settings.zalo,
                  messenger: settings.messenger,
                }}
                compact
                preferredDirection="up"
                label="Liên hệ ngay"
                buttonClassName="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#161B19] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1B5E4B]"
              />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
