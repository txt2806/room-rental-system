import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Layer 4 + Cloudflare Edge Hardening Middleware
 * - Origin-Lock Anti-Bypass: Chặn mọi request đánh trực tiếp vào IP VPS vượt qua Cloudflare WAF.
 * - Exploit Scanner Shield: Chặn sớm các đường dẫn dò lỗ hổng (/.env, /wp-admin, /.git...).
 * - Anti-Flood Guard: Chặn query string quá dài (cache-busting DDoS) và payload > 256 KB trên /api/*.
 * - Strict Origin/CORS allowlist & No-Cache/No-Index cho /admin/* và /api/admin/*.
 */

const MAX_API_QUERY_LENGTH = 1024;
const MAX_API_BODY_BYTES = 262_144; // 256 KB
const MAX_ADMIN_UPLOAD_BODY_BYTES = 16 * 1024 * 1024; // 16 MiB (15 MiB tổng ảnh + 1 MiB multipart framing) cho POST /api/admin/uploads
const ALLOWED_API_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"]);

const EXPLOIT_PROBE_PATTERNS = [
  /^\/\.env/i,
  /^\/\.git/i,
  /^\/\.svn/i,
  /^\/wp-admin/i,
  /^\/wp-login\.php/i,
  /^\/wp-content/i,
  /^\/xmlrpc\.php/i,
  /^\/phpmyadmin/i,
  /^\/cgi-bin/i,
  /^\/vendor\/phpunit/i,
  /\.php$/i,
];

function timingSafeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// Memoize allowlist ở cấp module thay vì new URL() lặp lại trên từng request
const ALLOWED_ORIGINS: ReadonlySet<string> = (() => {
  const origins = new Set<string>();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      origins.add(new URL(siteUrl).origin);
    } catch {
      /* ignore malformed env */
    }
  }
  const extra = process.env.CORS_ALLOWED_ORIGINS?.split(",") ?? [];
  for (const item of extra) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      /* ignore malformed entry */
    }
  }
  if (process.env.NODE_ENV !== "production") {
    origins.add("http://localhost:3000");
    origins.add("http://127.0.0.1:3000");
  }
  return origins;
})();

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // 1. Chặn CVE-2025-29927 (x-middleware-subrequest header spoofing) & null-byte / path traversal
  if (request.headers.has("x-middleware-subrequest")) {
    return new NextResponse("Forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  if (pathname.includes("\0") || pathname.includes("..")) {
    return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  }

  // 2. Exploit Scanner Shield — cắt ngay bot quét lỗ hổng trước khi chạm Next.js router
  if (EXPLOIT_PROBE_PATTERNS.some((pattern) => pattern.test(pathname))) {
    return new NextResponse(null, { status: 404 });
  }

  // 3. Cloudflare Origin-Lock Anti-Bypass (khi cấu hình CF_ORIGIN_VERIFY_SECRET ở production)
  // Miễn kiểm tra cho GET /api/health và GET /api/health/ready nội bộ dùng cho Docker/Nginx/monitoring (Nginx chặn /ready từ public).
  const isInternalHealthcheck =
    (pathname === "/api/health" || pathname === "/api/health/ready") && request.method === "GET";
  const originSecret = process.env.CF_ORIGIN_VERIFY_SECRET?.trim();
  if (originSecret && process.env.NODE_ENV === "production" && !isInternalHealthcheck) {
    const providedSecret = request.headers.get("x-origin-verify") ?? "";
    if (!timingSafeEqualStrings(providedSecret, originSecret)) {
      return new NextResponse("Forbidden: Direct origin access is disabled.", {
        status: 403,
        headers: {
          "Cache-Control": "no-store",
          "X-Origin-Lock": "enforced",
        },
      });
    }
  }

  const isApiRoute = pathname.startsWith("/api/");
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");

  if (isApiRoute) {
    // 4. Chặn HTTP Method bất thường (TRACE/TRACK/PROPFIND...) & Flood Query/Body
    if (!ALLOWED_API_METHODS.has(request.method)) {
      return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD, POST, PUT, DELETE, OPTIONS" } });
    }
    if (search.length > MAX_API_QUERY_LENGTH) {
      return NextResponse.json({ error: "Chuỗi truy vấn quá dài." }, { status: 414 });
    }

    // Fetch Metadata CSRF Defense (OWASP): chặn mọi request thay đổi dữ liệu mang Sec-Fetch-Site: cross-site
    const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
    if (
      secFetchSite === "cross-site" &&
      request.method !== "GET" &&
      request.method !== "HEAD" &&
      request.method !== "OPTIONS"
    ) {
      return NextResponse.json({ error: "Yêu cầu cross-site bị từ chối bởi chính sách CSRF." }, { status: 403 });
    }

    const maxBodyBytes =
      pathname === "/api/admin/uploads" && request.method === "POST"
        ? MAX_ADMIN_UPLOAD_BODY_BYTES
        : MAX_API_BODY_BYTES;
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
        return NextResponse.json({ error: "Dữ liệu gửi lên vượt quá giới hạn cho phép." }, { status: 413 });
      }
    }

    const origin = request.headers.get("origin");
    const isSameOrigin = origin ? origin === request.nextUrl.origin : true;
    const isAllowedOrigin = !origin || isSameOrigin || ALLOWED_ORIGINS.has(origin);

    // 5. Xử lý CORS Preflight (OPTIONS) nghiêm ngặt — không dùng wildcard "*"
    if (request.method === "OPTIONS") {
      if (!isAllowedOrigin) {
        return new NextResponse(null, { status: 403 });
      }
      const preflight = new NextResponse(null, { status: 204 });
      if (origin) {
        preflight.headers.set("Access-Control-Allow-Origin", origin);
        preflight.headers.set("Vary", "Origin");
      }
      preflight.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
      preflight.headers.set("Access-Control-Allow-Headers", "Content-Type");
      preflight.headers.set("Access-Control-Allow-Credentials", "true");
      preflight.headers.set("Access-Control-Max-Age", "600");
      return preflight;
    }

    // 6. Chặn cross-origin state-changing request không nằm trong allowlist
    if (!isAllowedOrigin && request.method !== "GET" && request.method !== "HEAD") {
      return NextResponse.json({ error: "Nguồn truy cập (CORS Origin) không được phép." }, { status: 403 });
    }

    const response = NextResponse.next();
    if (origin && isAllowedOrigin) {
      response.headers.set("Access-Control-Allow-Origin", origin);
      response.headers.set("Vary", "Origin");
    }
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    response.headers.set("X-Request-Id", crypto.randomUUID());

    if (pathname.startsWith("/api/admin/")) {
      response.headers.set("Cache-Control", "no-store, private");
      response.headers.set("Cloudflare-CDN-Cache-Control", "no-store");
    }
    return response;
  }

  // 7. Tuyệt đối không cho Cloudflare Edge cache trang /admin hoặc cho bot index
  if (isAdminRoute) {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "no-store, private");
    response.headers.set("Cloudflare-CDN-Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    return response;
  }

  return NextResponse.next();
}

export const config = {
  // Bỏ qua static assets Next.js và ảnh upload nội bộ (/uploads/*) để đạt độ trễ thấp nhất; bảo vệ toàn bộ pages, /admin và /api/*
  matcher: [
    "/((?!_next/static|_next/image|uploads/|favicon\\.ico|logo\\.png|img\\.png|hero-room\\.jpg|hero-room-mobile\\.webp|hero-room-desktop\\.webp|about-room\\.jpg|contact-room\\.jpg).*)",
  ],
};
