import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

const extraImageHosts = (process.env.NEXT_PUBLIC_ALLOWED_IMAGE_HOSTS ?? "")
  .split(",")
  .map((item) => item.trim().toLowerCase())
  .filter((host) => Boolean(host) && /^[a-z0-9.-]+$/.test(host));

const allowedImageHosts = Array.from(new Set(["images.unsplash.com", ...extraImageHosts]));
const cspImageHosts = allowedImageHosts.map((host) => `https://${host}`).join(" ");

// Layer 4: Helmet-grade HTTP Security Headers & Strict Content-Security-Policy (hỗ trợ Cloudflare Turnstile & ảnh local/whitelist)
const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${cspImageHosts} https://server.arcgisonline.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org`,
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self' https://challenges.cloudflare.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: cspDirectives },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(), usb=(), geolocation=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  htmlLimitedBots: /.*/,
  ...(process.env.NEXT_STANDALONE === "true" ? { output: "standalone" as const } : {}),
  experimental: {
    optimizePackageImports: ["lucide-react", "motion"],
  },
  distDir: isDev ? ".next-dev" : ".next",
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 640, 750, 828, 1080, 1200, 1360],
    imageSizes: [64, 128, 256, 320, 384],
    minimumCacheTTL: 3600,
    remotePatterns: allowedImageHosts.map((hostname) => ({
      protocol: "https" as const,
      hostname,
    })),
  },
  async headers() {
    const publicCacheHeaders = [
      {
        key: "Cache-Control",
        value: "public, max-age=0, must-revalidate, s-maxage=30, stale-while-revalidate=30",
      },
      {
        key: "Cloudflare-CDN-Cache-Control",
        value: "public, max-age=30, stale-while-revalidate=30",
      },
    ];
    const staticAssetHeaders = [
      {
        key: "Cache-Control",
        value: "public, max-age=31536000, immutable",
      },
    ];
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        source: "/uploads/rooms/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; sandbox" },
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/:file(hero-room-mobile\\.webp|hero-room-desktop\\.webp|img\\.png|logo\\.png|favicon\\.ico)",
        headers: staticAssetHeaders,
      },
      {
        source: "/",
        headers: publicCacheHeaders,
      },
      {
        source: "/rooms",
        headers: publicCacheHeaders,
      },
      {
        source: "/rooms/:slug",
        headers: publicCacheHeaders,
      },
      {
        source: "/map",
        headers: publicCacheHeaders,
      },
    ];
  },
};

export default nextConfig;
