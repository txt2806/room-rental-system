import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HT Apartment — Tìm phòng trọ rõ giá, gần nơi học",
    short_name: "HT Apartment",
    description:
      "Nền tảng tìm phòng trọ công khai, minh bạch giá thuê và chi phí điện nước, liên hệ trực tiếp không cần đăng nhập.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8F7F4",
    theme_color: "#1B5E4B",
    lang: "vi",
    icons: [
      {
        src: "/logo.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
