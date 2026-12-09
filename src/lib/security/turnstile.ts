/**
 * Cloudflare Turnstile Server-Side Verification (Canonical Siteverify)
 *
 * Bảo mật bắt buộc:
 * 1. Luôn xác thực token ở phía server (Node.js) tới challenges.cloudflare.com — KHÔNG BAO GIỜ gọi từ browser.
 * 2. Kiểm tra đồng thời: success === true, action khớp đúng bề mặt, và hostname nằm trong allowlist.
 * 3. Fail-closed khi Turnstile được kích hoạt (bất kỳ lỗi mạng/timeout/mismatch nào đều từ chối).
 */

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 8_000;

interface TurnstileSiteverifyResponse {
  success: boolean;
  "error-codes"?: string[];
  challenge_ts?: string;
  hostname?: string;
  action?: string;
  cdata?: string;
}

export interface TurnstileVerificationResult {
  ok: boolean;
  mode: "verified" | "dev-bypass" | "disabled" | "rejected";
  error?: string;
  errorCodes?: string[];
}

export function getTurnstileSiteKey(): string {
  return (
    process.env.TURNSTILE_SITE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
    ""
  );
}

export function isTurnstileConfigured(): boolean {
  return Boolean(getTurnstileSiteKey() || process.env.TURNSTILE_SECRET?.trim());
}

export function getTurnstileRuntimeState(): {
  siteKey: string;
  configError: string | null;
} {
  const siteKey = getTurnstileSiteKey();
  const secret = process.env.TURNSTILE_SECRET?.trim() || "";
  const isProd = process.env.NODE_ENV === "production";
  const strictlyRequiredInProd = process.env.TURNSTILE_REQUIRED_IN_PROD === "true";

  if (!siteKey && !secret) {
    if (isProd && strictlyRequiredInProd) {
      console.error("[Turnstile] TURNSTILE_REQUIRED_IN_PROD=true nhưng thiếu TURNSTILE_SITE_KEY và TURNSTILE_SECRET.");
      return {
        siteKey: "",
        configError:
          "Thiếu cấu hình Cloudflare Turnstile bắt buộc trên máy chủ (TURNSTILE_SITE_KEY / TURNSTILE_SECRET). Kiểm tra biến môi trường trước khi đăng nhập.",
      };
    }
    return { siteKey: "", configError: null };
  }

  if (secret && !siteKey) {
    console.error("[Turnstile] TURNSTILE_SECRET đã bật nhưng thiếu TURNSTILE_SITE_KEY / NEXT_PUBLIC_TURNSTILE_SITE_KEY.");
    return {
      siteKey: "",
      configError:
        "Máy chủ đã bật TURNSTILE_SECRET nhưng thiếu site key công khai (TURNSTILE_SITE_KEY) nên widget xác minh không thể hiển thị.",
    };
  }

  if (siteKey && !secret) {
    console.error("[Turnstile] Đã có site key công khai nhưng thiếu TURNSTILE_SECRET.");
    return {
      siteKey,
      configError:
        "Thiếu TURNSTILE_SECRET ở phía máy chủ. Đăng nhập sẽ bị từ chối cho tới khi bổ sung đủ cấu hình Turnstile.",
    };
  }

  if (isProd && getAllowedHostnames().size === 0) {
    console.error("[Turnstile] Thiếu TURNSTILE_HOSTNAMES hoặc NEXT_PUBLIC_SITE_URL hợp lệ ở production.");
    return {
      siteKey,
      configError:
        "Thiếu danh sách hostname cho phép của Turnstile (TURNSTILE_HOSTNAMES hoặc NEXT_PUBLIC_SITE_URL).",
    };
  }

  return { siteKey, configError: null };
}

function getAllowedHostnames(): Set<string> {
  const allowed = new Set<string>();
  const isProd = process.env.NODE_ENV === "production";

  const rawList = process.env.TURNSTILE_HOSTNAMES?.split(",") ?? [];
  for (const item of rawList) {
    const host = item.trim().toLowerCase();
    if (!host) continue;
    // Không bao giờ cho phép localhost/127.0.0.1 trong allowlist production
    if (isProd && (host === "localhost" || host === "127.0.0.1" || host === "::1")) {
      continue;
    }
    allowed.add(host);
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      const host = new URL(siteUrl).hostname.toLowerCase();
      if (!isProd || (host !== "localhost" && host !== "127.0.0.1" && host !== "::1")) {
        allowed.add(host);
      }
    } catch {
      /* ignore malformed URL */
    }
  }

  if (!isProd) {
    allowed.add("localhost");
    allowed.add("127.0.0.1");
    // Cloudflare official testing sitekey trả về hostname "example.com"
    allowed.add("example.com");
  }

  return allowed;
}

export async function verifyTurnstileToken(params: {
  token: string | null | undefined;
  expectedAction: string;
  remoteIp?: string;
}): Promise<TurnstileVerificationResult> {
  const secret = process.env.TURNSTILE_SECRET?.trim() || "";
  const siteKey = getTurnstileSiteKey();
  const isProd = process.env.NODE_ENV === "production";
  const strictlyRequiredInProd = process.env.TURNSTILE_REQUIRED_IN_PROD === "true";

  // Nếu cả siteKey và secret đều chưa cấu hình
  if (!secret && !siteKey) {
    if (isProd && strictlyRequiredInProd) {
      return {
        ok: false,
        mode: "rejected",
        error: "Hệ thống chưa cấu hình Cloudflare Turnstile bảo vệ đăng nhập.",
      };
    }
    return { ok: true, mode: isProd ? "disabled" : "dev-bypass" };
  }

  // Nếu cấu hình khuyết 1 nửa (có siteKey thiếu secret hoặc có secret thiếu siteKey) -> fail-closed tuyệt đối
  if (!secret || !siteKey) {
    console.error("[Turnstile] Cấu hình Turnstile thiếu một vế (TURNSTILE_SITE_KEY / TURNSTILE_SECRET).");
    return {
      ok: false,
      mode: "rejected",
      error: "Cấu hình xác thực bảo mật Turnstile chưa đầy đủ. Liên hệ quản trị viên.",
    };
  }

  const allowedHostnames = getAllowedHostnames();
  if (isProd && allowedHostnames.size === 0) {
    console.error("[Turnstile] Không có hostname hợp lệ trong TURNSTILE_HOSTNAMES / NEXT_PUBLIC_SITE_URL ở production.");
    return {
      ok: false,
      mode: "rejected",
      error: "Thiếu cấu hình tên miền xác minh bảo mật Turnstile trên máy chủ.",
    };
  }

  const token = params.token?.trim();
  if (!token || token.length > 2048) {
    return {
      ok: false,
      mode: "rejected",
      error: "Vui lòng hoàn tất xác minh bảo mật Cloudflare trước khi đăng nhập.",
    };
  }

  const body = new URLSearchParams();
  body.set("secret", secret);
  body.set("response", token);
  body.set("idempotency_key", crypto.randomUUID());
  if (params.remoteIp && params.remoteIp !== "127.0.0.1" && params.remoteIp !== "::1") {
    body.set("remoteip", params.remoteIp);
  }

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        mode: "rejected",
        error: "Không thể kết nối máy chủ xác minh Cloudflare. Vui lòng thử lại.",
      };
    }

    const outcome = (await response.json()) as TurnstileSiteverifyResponse;
    if (!outcome.success) {
      return {
        ok: false,
        mode: "rejected",
        error: "Phiên xác minh Cloudflare đã hết hạn hoặc không hợp lệ. Vui lòng thử lại.",
        errorCodes: outcome["error-codes"],
      };
    }

    // Kiểm tra action khớp chính xác (chống dùng token từ form khác; bắt buộc có action ở production)
    const returnedAction = outcome.action?.trim() ?? "";
    if ((isProd && returnedAction !== params.expectedAction) || (returnedAction && returnedAction !== params.expectedAction)) {
      return {
        ok: false,
        mode: "rejected",
        error: "Mã xác minh không khớp hành động yêu cầu.",
      };
    }

    // Kiểm tra hostname khớp allowlist (chống cross-site token replay)
    if (allowedHostnames.size > 0) {
      const returnedHost = outcome.hostname?.toLowerCase() ?? "";
      if (!returnedHost || !allowedHostnames.has(returnedHost)) {
        return {
          ok: false,
          mode: "rejected",
          error: "Tên miền xác minh bảo mật không hợp lệ.",
        };
      }
    }

    return { ok: true, mode: "verified" };
  } catch (error) {
    console.error("[Turnstile] Siteverify network/timeout error:", error);
    return {
      ok: false,
      mode: "rejected",
      error: "Quá thời gian xác minh bảo mật Cloudflare. Vui lòng thử lại.",
    };
  }
}
