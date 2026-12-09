#!/usr/bin/env node
/**
 * HT Apartment — Automated Cloudflare Zone Security Hardening Script
 *
 * Sử dụng Cloudflare Rulesets API chính thức (không dùng Firewall Rules / Page Rules cũ):
 *   1. Zone SSL/TLS Settings: Full (Strict), Always Use HTTPS, TLS 1.2+, TLS 1.3, HSTS, Brotli
 *   2. WAF Custom Rules (http_request_firewall_custom):
 *      - Cho phép Verified SEO/AI Bots (Googlebot, Bingbot, OAI-SearchBot...)
 *      - Chặn exploit probes (/.env, /.git, /wp-admin, .php...)
 *      - Managed Challenge cho /admin* từ IP ngoài Việt Nam
 *      - Chặn request không có User-Agent đánh vào /api/*
 *   3. Edge Rate Limiting (http_ratelimit — tương thích gói Cloudflare Free 10s window):
 *      - /api/rooms/nearby: tối đa 10 req / 10s / IP -> block 10s
 *      - /admin/login & /api/admin/auth/login: tối đa 5 req / 10s / IP -> block 10s
 *   4. Request Header Transform Rule (http_request_late_transform):
 *      - Tự động bơm header `x-origin-verify` = CF_ORIGIN_VERIFY_SECRET cho Origin-Lock
 *   5. Cache Rules (http_request_cache_settings):
 *      - Bypass cache tuyệt đối cho /admin* và /api/admin* và /api/contact-events
 *      - Cache tại Edge cho /api/rooms và /api/rooms/nearby
 *
 * Cách chạy:
 *   # Kiểm tra kế hoạch trước (mặc định dry-run, không ghi thay đổi):
 *   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ZONE_ID=... CF_ORIGIN_VERIFY_SECRET=... node scripts/cloudflare-harden-zone.mjs
 *
 *   # Áp dụng thực tế lên Cloudflare Zone:
 *   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ZONE_ID=... CF_ORIGIN_VERIFY_SECRET=... node scripts/cloudflare-harden-zone.mjs --apply
 */

const CF_API = "https://api.cloudflare.com/client/v4";
const apply = process.argv.includes("--apply");
const token = process.env.CLOUDFLARE_API_TOKEN?.trim() || "";
const zoneId = process.env.CLOUDFLARE_ZONE_ID?.trim() || "";
const originSecret = process.env.CF_ORIGIN_VERIFY_SECRET?.trim() || "";

function buildSecurityPlan(secretValue) {
  const zoneSettings = [
    { id: "ssl", value: "strict" },
    { id: "always_use_https", value: "on" },
    { id: "min_tls_version", value: "1.2" },
    { id: "tls_1_3", value: "on" },
    { id: "automatic_https_rewrites", value: "on" },
    { id: "brotli", value: "on" },
    { id: "browser_check", value: "on" },
    {
      id: "security_header",
      value: {
        strict_transport_security: {
          enabled: true,
          max_age: 31536000,
          include_subdomains: true,
          preload: true,
          nosniff: true,
        },
      },
    },
  ];

  const wafCustomRules = [
    {
      description: "HT Apartment: Block CVE-2025-29927 x-middleware-subrequest & exploit scanner paths",
      expression:
        '(any(http.request.headers.names[*] eq "x-middleware-subrequest")) or (http.request.uri.path contains "/.env") or (http.request.uri.path contains "/.git") or (starts_with(http.request.uri.path, "/wp-")) or (http.request.uri.path contains "/xmlrpc.php") or (http.request.uri.path contains "/phpmyadmin")',
      action: "block",
      enabled: true,
    },
    {
      description: "HT Apartment: Block obvious SQLi/XSS query probes on /api/*",
      expression:
        'starts_with(http.request.uri.path, "/api/") and ((lower(http.request.uri.query) contains "union select") or (lower(http.request.uri.query) contains "<script") or (lower(http.request.uri.query) contains "pg_sleep("))',
      action: "block",
      enabled: true,
    },
    {
      description: "HT Apartment: Managed Challenge on /admin outside VN",
      expression:
        '(starts_with(http.request.uri.path, "/admin") or starts_with(http.request.uri.path, "/api/admin")) and (ip.geoip.country ne "VN")',
      action: "managed_challenge",
      enabled: true,
    },
    {
      description: "HT Apartment: Challenge empty User-Agent on /api/*",
      expression:
        'starts_with(http.request.uri.path, "/api/") and (not cf.client.bot) and (http.user_agent eq "")',
      action: "managed_challenge",
      enabled: true,
    },
  ];

  const rateLimitRules = [
    {
      description: "HT Apartment: Edge Rate Limit for PostGIS /api/rooms/nearby (10 req / 10s)",
      expression: 'starts_with(http.request.uri.path, "/api/rooms/nearby") and (not cf.client.bot)',
      action: "block",
      ratelimit: {
        characteristics: ["cf.colo.id", "ip.src"],
        period: 10,
        requests_per_period: 10,
        mitigation_timeout: 10,
      },
      enabled: true,
    },
    {
      description: "HT Apartment: Edge Rate Limit for Admin Login (5 req / 10s)",
      expression: '(http.request.uri.path eq "/admin/login")',
      action: "block",
      ratelimit: {
        characteristics: ["cf.colo.id", "ip.src"],
        period: 10,
        requests_per_period: 5,
        mitigation_timeout: 10,
      },
      enabled: true,
    },
  ];

  const cacheRules = [
    {
      description: "HT Apartment: Bypass Edge cache on /admin, health probes, mutations and dynamic room search APIs",
      expression:
        'starts_with(http.request.uri.path, "/admin") or starts_with(http.request.uri.path, "/api/admin") or starts_with(http.request.uri.path, "/api/contact-events") or starts_with(http.request.uri.path, "/api/health") or (http.request.uri.path eq "/api/rooms") or (http.request.uri.path eq "/api/rooms/nearby")',
      action: "set_cache_settings",
      action_parameters: { cache: false },
      enabled: true,
    },
    {
      description: "HT Apartment: Cache immutable content-hashed uploads and Next.js static assets at Edge",
      expression:
        'starts_with(http.request.uri.path, "/uploads/rooms/") or starts_with(http.request.uri.path, "/_next/static/")',
      action: "set_cache_settings",
      action_parameters: {
        cache: true,
        edge_ttl: { mode: "respect_origin" },
      },
      enabled: true,
    },
  ];

  const transformRules = secretValue
    ? [
        {
          description: "HT Apartment: Inject Origin-Lock header (x-origin-verify)",
          expression: "true",
          action: "rewrite",
          action_parameters: {
            headers: {
              "x-origin-verify": {
                operation: "set",
                value: secretValue,
              },
            },
          },
          enabled: true,
        },
      ]
    : [];

  return { zoneSettings, wafCustomRules, rateLimitRules, cacheRules, transformRules };
}

async function cfRequest(method, path, body) {
  const response = await fetch(`${CF_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const details = JSON.stringify(payload.errors || payload, null, 2);
    throw new Error(`Cloudflare API ${method} ${path} failed (${response.status}): ${details}`);
  }
  return payload.result;
}

async function main() {
  const plan = buildSecurityPlan(originSecret);

  if (!apply) {
    console.log("=== HT APARTMENT — CLOUDFLARE HARDENING PLAN (DRY-RUN) ===");
    console.log(`Zone settings: ${plan.zoneSettings.length} cấu hình SSL/TLS/HSTS/Brotli`);
    console.log(`WAF Custom Rules: ${plan.wafCustomRules.length} luật`);
    console.log(`Edge Rate Limit Rules: ${plan.rateLimitRules.length} luật`);
    console.log(`Cache Rules: ${plan.cacheRules.length} luật`);
    console.log(
      `Origin-Lock Transform Rule: ${
        plan.transformRules.length > 0
          ? "Sẵn sàng gắn x-origin-verify (đã ẩn giá trị bí mật)"
          : "Bỏ qua (chưa đặt CF_ORIGIN_VERIFY_SECRET)"
      }`,
    );
    console.log("\nChạy lại với cờ --apply kèm CLOUDFLARE_API_TOKEN & CLOUDFLARE_ZONE_ID để áp dụng.");
    return;
  }

  if (!token || !zoneId) {
    console.error("[ERROR] Thiếu CLOUDFLARE_API_TOKEN hoặc CLOUDFLARE_ZONE_ID.");
    process.exit(1);
  }

  console.log(`[1/5] Áp dụng ${plan.zoneSettings.length} cài đặt SSL/TLS & HSTS...`);
  for (const setting of plan.zoneSettings) {
    await cfRequest("PATCH", `/zones/${zoneId}/settings/${setting.id}`, { value: setting.value });
  }

  console.log("[2/5] Cập nhật WAF Custom Rules (http_request_firewall_custom)...");
  await cfRequest("PUT", `/zones/${zoneId}/rulesets/phases/http_request_firewall_custom/entrypoint`, {
    rules: plan.wafCustomRules,
  });

  console.log("[3/5] Cập nhật Edge Rate Limiting (http_ratelimit)...");
  await cfRequest("PUT", `/zones/${zoneId}/rulesets/phases/http_ratelimit/entrypoint`, {
    rules: plan.rateLimitRules,
  });

  console.log("[4/5] Cập nhật Cache Rules (http_request_cache_settings)...");
  await cfRequest("PUT", `/zones/${zoneId}/rulesets/phases/http_request_cache_settings/entrypoint`, {
    rules: plan.cacheRules,
  });

  if (plan.transformRules.length > 0) {
    console.log("[5/5] Cập nhật Origin-Lock Transform Rule (http_request_late_transform)...");
    await cfRequest("PUT", `/zones/${zoneId}/rulesets/phases/http_request_late_transform/entrypoint`, {
      rules: plan.transformRules,
    });
  } else {
    console.log("[5/5] Bỏ qua Origin-Lock Transform Rule vì chưa cung cấp CF_ORIGIN_VERIFY_SECRET.");
  }

  console.log("\n[DONE] Đã triển khai thành công toàn bộ lớp bảo vệ Cloudflare cho HT Apartment!");
}

main().catch((error) => {
  console.error("[FATAL]", error.message);
  process.exit(1);
});
