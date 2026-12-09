import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

// Chỉ chặn khu vực quản trị & API nội bộ.
// KHÔNG disallow URL tham số (?q=, ?price=, ?lat=, ?lng=, ?radius=...) để Googlebot có thể thu thập và đọc đúng thẻ <meta name="robots" content="noindex, follow"> + canonical.
const BLOCKED_PATHS = ["/admin/", "/api/"];

export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl();

  return {
    rules: [
      {
        userAgent: [
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "ClaudeBot",
          "Claude-Web",
          "PerplexityBot",
          "Google-Extended",
          "Applebot-Extended",
          "Amazonbot",
          "meta-externalagent",
        ],
        allow: ["/", "/rooms", "/rooms/", "/map", "/llms.txt"],
        disallow: BLOCKED_PATHS,
      },
      {
        userAgent: "*",
        allow: ["/", "/rooms", "/rooms/", "/map", "/llms.txt"],
        disallow: BLOCKED_PATHS,
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
