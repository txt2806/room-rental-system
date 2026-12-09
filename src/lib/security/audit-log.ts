/**
 * Structured Security Audit Logger (SIEM / Logflare / Cloudflare Logpush ready)
 *
 * Quy tắc an toàn:
 * - TUYỆT ĐỐI không ghi mật khẩu, session token, secret key hay cookie thô.
 * - Xuất JSON 1 dòng chuẩn để dễ thu thập cảnh báo khi có tấn công brute-force,
 *   origin bypass, SSRF hoặc bất thường quyền SUPER_ADMIN.
 */

export type SecurityEventType =
  | "ADMIN_LOGIN_SUCCESS"
  | "ADMIN_LOGIN_FAILED"
  | "ADMIN_LOGIN_RATE_LIMITED"
  | "ADMIN_LOGIN_GLOBAL_LOCKED"
  | "ADMIN_LOGIN_TURNSTILE_REJECTED"
  | "ADMIN_LOGOUT"
  | "ADMIN_UNAUTHORIZED_API"
  | "ADMIN_ROOM_MUTATION"
  | "ORIGIN_LOCK_BLOCKED"
  | "UPSTREAM_BILLING_GUARD_TRIPPED";

export interface SecurityEventPayload {
  event: SecurityEventType;
  ip?: string;
  actor?: string;
  path?: string;
  reason?: string;
  meta?: Record<string, string | number | boolean | null | undefined>;
}

function redactEmail(email?: string): string | undefined {
  if (!email) return undefined;
  const trimmed = email.trim().toLowerCase();
  const [local, domain] = trimmed.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

export function logSecurityEvent(payload: SecurityEventPayload): void {
  const entry = {
    ts: new Date().toISOString(),
    level: payload.event.includes("FAILED") || payload.event.includes("BLOCKED") || payload.event.includes("REJECTED") || payload.event.includes("LOCKED")
      ? "warn"
      : "info",
    category: "security",
    event: payload.event,
    ip: payload.ip?.slice(0, 64),
    actor: redactEmail(payload.actor),
    path: payload.path?.slice(0, 160),
    reason: payload.reason?.slice(0, 200),
    ...(payload.meta ? { meta: payload.meta } : {}),
  };

  if (entry.level === "warn") {
    console.warn(JSON.stringify(entry));
  } else {
    console.info(JSON.stringify(entry));
  }
}
