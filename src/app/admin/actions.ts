"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { siteSettings } from "@/db/schema";
import {
  clearAdminSession,
  createAdminSession,
  requireAdminSession,
  verifyAdminCredentials,
} from "@/lib/auth";
import {
  revalidateSiteSettingsAfterCommit,
  updateRoomQuickPriceTransactional,
} from "@/lib/admin-room-service";
import {
  RATE_LIMITERS,
  consumeRateLimit,
  getClientIpFromHeaders,
  logSecurityEvent,
  peekRateLimit,
  requiredFiniteInt,
  requiredFiniteNumber,
  sanitizeText,
  verifyTurnstileToken,
} from "@/lib/security";

export type AdminActionState = {
  ok: boolean;
  message: string;
  dbSaved?: boolean;
  cacheRefreshed?: boolean;
  retrySlugs?: string[];
};

const loginSchema = z.object({
  email: z.string().trim().email("Email không hợp lệ."),
  password: z.string().min(8, "Mật khẩu phải có ít nhất 8 ký tự.").max(128, "Mật khẩu tối đa 128 ký tự."),
});

export async function loginAction(_: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const reqHeaders = await headers();
  const clientIp = getClientIpFromHeaders(reqHeaders);
  const fakeReq = new Request("http://localhost/admin/login");

  // 1. Chặn brute-force theo từng IP (8 lần / 15 phút) trước khi tốn tài nguyên
  const rlIp = await consumeRateLimit(fakeReq, RATE_LIMITERS.adminLoginLimiter, clientIp);
  if (!rlIp.allowed) {
    logSecurityEvent({ event: "ADMIN_LOGIN_RATE_LIMITED", ip: clientIp, path: "/admin/login" });
    return {
      ok: false,
      message: `Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau ${Math.ceil(rlIp.retryAfterSec / 60)} phút.`,
    };
  }

  // 2. Xác minh Cloudflare Turnstile TRƯỚC khi chạm bộ đếm toàn cục hoặc CPU scrypt (chống bot khóa Admin DoS)
  const turnstileToken = formData.get("cf-turnstile-response");
  const turnstileCheck = await verifyTurnstileToken({
    token: typeof turnstileToken === "string" ? turnstileToken : null,
    expectedAction: "admin_login",
    remoteIp: clientIp,
  });
  if (!turnstileCheck.ok) {
    logSecurityEvent({
      event: "ADMIN_LOGIN_TURNSTILE_REJECTED",
      ip: clientIp,
      path: "/admin/login",
      reason: turnstileCheck.error,
    });
    return {
      ok: false,
      message: turnstileCheck.error || "Xác minh bảo mật Cloudflare chưa hợp lệ.",
    };
  }

  // 3. Kiểm tra trạng thái khóa toàn cục (chỉ bị kích hoạt bởi các lần SAI mật khẩu đã qua Turnstile)
  const globalPeek = await peekRateLimit(RATE_LIMITERS.adminGlobalLoginLimiter, "all");
  if (!globalPeek.allowed) {
    logSecurityEvent({ event: "ADMIN_LOGIN_GLOBAL_LOCKED", ip: clientIp, path: "/admin/login" });
    return {
      ok: false,
      message: "Hệ thống đang tạm khóa đăng nhập quản trị do phát hiện nhiều lần sai mật khẩu bất thường. Thử lại sau ít phút.",
    };
  }

  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." };
  }

  if (!(await verifyAdminCredentials(parsed.data.email, parsed.data.password))) {
    // Chỉ cộng bộ đếm distributed brute-force khi thực sự sai mật khẩu
    await consumeRateLimit(fakeReq, RATE_LIMITERS.adminGlobalLoginLimiter, "all");
    logSecurityEvent({
      event: "ADMIN_LOGIN_FAILED",
      ip: clientIp,
      actor: parsed.data.email,
      path: "/admin/login",
    });
    return { ok: false, message: "Email hoặc mật khẩu chưa đúng." };
  }

  logSecurityEvent({
    event: "ADMIN_LOGIN_SUCCESS",
    ip: clientIp,
    actor: parsed.data.email,
    path: "/admin/login",
  });
  await createAdminSession(parsed.data.email, "SUPER_ADMIN");
  redirect("/admin");
}

export async function logoutAction() {
  const reqHeaders = await headers();
  const clientIp = getClientIpFromHeaders(reqHeaders);
  const previous = await clearAdminSession();
  logSecurityEvent({
    event: "ADMIN_LOGOUT",
    ip: clientIp,
    actor: previous?.email,
    path: "/admin",
  });
  redirect("/admin/login");
}

export async function quickPriceAction(_: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const session = await requireAdminSession();
  const reqHeaders = await headers();
  const clientIp = getClientIpFromHeaders(reqHeaders);
  const rl = await consumeRateLimit(new Request("http://localhost/admin"), RATE_LIMITERS.adminMutationLimiter, clientIp);
  if (!rl.allowed) return { ok: false, message: "Thao tác quá nhanh. Vui lòng thử lại sau ít giây." };

  if (!db) return { ok: false, message: "Chưa kết nối DATABASE_URL." };
  const parsed = z
    .object({
      id: z.string().uuid("ID phòng không hợp lệ."),
      basePrice: requiredFiniteInt(100_000, 500_000_000, "Giá thuê phải từ 100.000 đ đến 500.000.000 đ."),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message || "Giá thuê chưa hợp lệ." };

  const result = await updateRoomQuickPriceTransactional(parsed.data.id, parsed.data.basePrice);
  if (!result.ok) {
    return { ok: false, dbSaved: false, message: result.message };
  }

  logSecurityEvent({
    event: "ADMIN_ROOM_MUTATION",
    ip: clientIp,
    actor: session.email,
    path: "ACTION quickPriceAction",
    meta: {
      roomId: parsed.data.id,
      basePrice: parsed.data.basePrice,
      cacheRefreshed: result.cacheRefresh.ok,
    },
  });
  return {
    ok: true,
    dbSaved: true,
    cacheRefreshed: result.cacheRefresh.ok,
    retrySlugs: result.retrySlugs,
    message: result.message,
  };
}

const settingsSchema = z
  .object({
    brandName: z.string().trim().min(2, "Tên thương hiệu tối thiểu 2 ký tự.").max(100),
    brokerName: z.string().trim().min(2, "Tên người môi giới tối thiểu 2 ký tự.").max(100),
    phone: z.string().trim().max(20).optional().default(""),
    zalo: z.string().trim().max(20).optional().default(""),
    messenger: z.string().trim().max(180).optional().default(""),
    serviceArea: z.string().trim().min(2, "Khu vực phục vụ tối thiểu 2 ký tự.").max(180),
    defaultLatitude: requiredFiniteNumber(-90, 90, "Vĩ độ mặc định phải từ -90 đến 90."),
    defaultLongitude: requiredFiniteNumber(-180, 180, "Kinh độ mặc định phải từ -180 đến 180."),
  })
  .superRefine((data, ctx) => {
    const phoneDigits = data.phone.replace(/\D/g, "");
    const zaloDigits = data.zalo.replace(/\D/g, "");
    const msgClean = data.messenger.trim();

    if (data.phone && phoneDigits.length < 8) {
      ctx.addIssue({ code: "custom", path: ["phone"], message: "Số điện thoại phải có ít nhất 8 chữ số." });
    }
    if (data.zalo && zaloDigits.length < 8) {
      ctx.addIssue({ code: "custom", path: ["zalo"], message: "Số Zalo phải có ít nhất 8 chữ số (hoặc để trống nếu không dùng)." });
    }
    if (!phoneDigits && !zaloDigits && !msgClean) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Cần cấu hình ít nhất 1 kênh liên hệ (Số điện thoại, Zalo hoặc Messenger).",
      });
    }
  });

export async function saveSettingsAction(_: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const session = await requireAdminSession();
  const reqHeaders = await headers();
  const clientIp = getClientIpFromHeaders(reqHeaders);
  const rl = await consumeRateLimit(
    new Request("http://localhost/admin/settings"),
    RATE_LIMITERS.adminMutationLimiter,
    clientIp,
  );
  if (!rl.allowed) return { ok: false, message: "Thao tác quá nhanh. Vui lòng thử lại sau ít giây." };

  if (!db) return { ok: false, message: "Chưa kết nối DATABASE_URL. Không có dữ liệu nào được ghi." };
  const parsed = settingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message || "Thông tin liên hệ chưa hợp lệ." };
  }

  const sanitized = {
    brandName: sanitizeText(parsed.data.brandName, 100),
    brokerName: sanitizeText(parsed.data.brokerName, 100),
    phone: sanitizeText(parsed.data.phone, 20),
    zalo: sanitizeText(parsed.data.zalo, 20),
    messenger: sanitizeText(parsed.data.messenger, 180),
    serviceArea: sanitizeText(parsed.data.serviceArea, 180),
    defaultLatitude: parsed.data.defaultLatitude,
    defaultLongitude: parsed.data.defaultLongitude,
  };

  try {
    await db
      .insert(siteSettings)
      .values({ id: "default", ...sanitized })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: { ...sanitized, updatedAt: new Date() },
      });
  } catch (error) {
    console.error("saveSettingsAction DB commit failed:", error);
    return { ok: false, dbSaved: false, message: "Không thể lưu cấu hình liên hệ. Kiểm tra cơ sở dữ liệu." };
  }

  const cacheRefresh = await revalidateSiteSettingsAfterCommit();
  logSecurityEvent({
    event: "ADMIN_ROOM_MUTATION",
    ip: clientIp,
    actor: session.email,
    path: "ACTION saveSettingsAction",
    meta: { cacheRefreshed: cacheRefresh.ok },
  });
  return {
    ok: true,
    dbSaved: true,
    cacheRefreshed: cacheRefresh.ok,
    message: cacheRefresh.ok
      ? "Đã lưu thông tin liên hệ và làm mới bản công khai."
      : `Đã lưu thông tin liên hệ vào cơ sở dữ liệu, nhưng làm mới bản công khai chưa hoàn tất (${cacheRefresh.warnings.join("; ")}).`,
  };
}
