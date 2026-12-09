import type { MetadataRoute } from "next";
import { getPublishedSitemapRoomsStrict } from "@/lib/repository";
import { buildCanonicalUrl } from "@/lib/seo";

// Dynamic để không bao giờ bake sitemap 0 phòng khi build không có DB; truy vấn siêu nhẹ chỉ đọc slug/status/updatedAt qua unstable_cache 60s
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Xuất danh mục URL canonical công khai đủ điều kiện index từ PostgreSQL; ném lỗi khi DB sự cố để không xuất sitemap 0 phòng
  const rooms = await getPublishedSitemapRoomsStrict();
  // Chỉ gắn lastModified khi có ngày cập nhật nội dung thật trong DB (không dùng new Date() giả)
  const latestMs = rooms.reduce((max, room) => {
    const ts = Date.parse(room.updatedAt);
    return Number.isFinite(ts) && ts > max ? ts : max;
  }, 0);
  const latestDate = latestMs > 0 ? new Date(latestMs) : undefined;

  return [
    {
      url: buildCanonicalUrl("/"),
      ...(latestDate ? { lastModified: latestDate } : {}),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: buildCanonicalUrl("/rooms"),
      ...(latestDate ? { lastModified: latestDate } : {}),
      changeFrequency: "daily",
      priority: 0.95,
    },
    {
      url: buildCanonicalUrl("/map"),
      ...(latestDate ? { lastModified: latestDate } : {}),
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...rooms.map((room) => {
      const updatedMs = Date.parse(room.updatedAt);
      return {
        url: buildCanonicalUrl(`/rooms/${room.slug}`),
        ...(Number.isFinite(updatedMs) ? { lastModified: new Date(updatedMs) } : {}),
        changeFrequency: "weekly" as const,
        priority: room.status === "AVAILABLE" ? 0.85 : 0.7,
      };
    }),
  ];
}
