import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Plus_Jakarta_Sans } from "next/font/google";
import { DeferredToaster } from "@/components/public/DeferredToaster";
import { getSiteUrl } from "@/lib/seo/config";
import "./globals.css";

// Dùng display: "optional" để đạt CLS = 0 tuyệt đối trên cả PC và Mobile (không nháy/dịch chuyển chữ khi font tải xong)
const display = Plus_Jakarta_Sans({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "optional",
});

const body = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  variable: "--font-body",
  weight: ["400", "600"],
  preload: false,
  display: "optional",
});

const siteUrl = getSiteUrl();

export const viewport: Viewport = {
  themeColor: "#F8F7F4",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: "HT Apartment",
  category: "real estate",
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "any" }],
    apple: "/img.png",
  },
  title: {
    default: "HT Apartment — Tìm phòng trọ rõ giá thuê & chi phí điện nước",
    template: "%s | HT Apartment",
  },
  description:
    "Website môi giới phòng trọ công khai giá thuê, đơn giá điện nước, dịch vụ và tình trạng phòng. Xem ảnh, so sánh chi phí tháng và liên hệ trực tiếp không cần tài khoản.",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    title: "HT Apartment — Tìm phòng trọ rõ giá thuê & chi phí điện nước",
    description:
      "So sánh phòng trọ công khai giá thuê, điện nước, dịch vụ và liên hệ trực tiếp người phụ trách không cần đăng nhập.",
    type: "website",
    locale: "vi_VN",
    siteName: "HT Apartment",
    images: [
      {
        url: "/hero-room.jpg",
        width: 1200,
        height: 800,
        alt: "HT Apartment — Danh sách phòng trọ công khai",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "HT Apartment — Tìm phòng trọ rõ giá thuê & chi phí điện nước",
    description: "Xem danh sách phòng trọ công khai, rõ giá điện nước và liên hệ trực tiếp.",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" className={`${display.variable} ${body.variable}`}>
      <body>
        {children}
        <DeferredToaster />
      </body>
    </html>
  );
}
