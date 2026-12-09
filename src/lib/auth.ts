import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";

const scryptAsync = promisify(scryptCb);

// Trên HTTPS production dùng prefix `__Host-` chống Subdomain Cookie Tossing & Session Fixation (CWE-384)
const LEGACY_COOKIE_NAME = "ht_admin_session";
const ADMIN_COOKIE_NAME =
  process.env.NODE_ENV === "production" ? "__Host-ht_admin_session" : LEGACY_COOKIE_NAME;
const ADMIN_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const DUMMY_SALT = "ht-apartment-constant-time-dummy-salt-v1";
const MAX_REVOKED_JTIS = 5_000;

type AdminRole = "SUPER_ADMIN";

export interface AdminSession {
  email: string;
  role: AdminRole;
  exp: number;
  jti: string;
}

const globalRevocation = globalThis as unknown as {
  __htRevokedJti?: Map<string, number>;
};
const revokedJtiMap = globalRevocation.__htRevokedJti ?? new Map<string, number>();
globalRevocation.__htRevokedJti = revokedJtiMap;

function pruneRevokedJti(now: number) {
  for (const [k, exp] of revokedJtiMap) {
    if (exp <= now) revokedJtiMap.delete(k);
  }
  while (revokedJtiMap.size >= MAX_REVOKED_JTIS) {
    const oldest = revokedJtiMap.keys().next().value;
    if (!oldest) break;
    revokedJtiMap.delete(oldest);
  }
}

async function revokeSessionJti(jti: string, expMs: number): Promise<void> {
  const now = Date.now();
  const ttlSec = Math.max(60, Math.ceil((expMs - now) / 1000));
  if (revokedJtiMap.size >= MAX_REVOKED_JTIS) pruneRevokedJti(now);
  revokedJtiMap.set(jti, Math.max(expMs, now + 60_000));

  const restUrl = process.env.REDIS_REST_URL?.trim();
  const restToken = process.env.REDIS_REST_TOKEN?.trim();
  if (!restUrl || !restToken) return;

  try {
    await fetch(`${restUrl.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([["SETEX", `revoked:jti:${jti}`, String(ttlSec), "1"]]),
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });
  } catch {
    /* Local memory revocation remains active */
  }
}

async function isSessionJtiRevoked(jti: string): Promise<boolean> {
  const now = Date.now();
  const localExp = revokedJtiMap.get(jti);
  if (localExp !== undefined) {
    if (localExp > now) return true;
    revokedJtiMap.delete(jti);
  }

  const restUrl = process.env.REDIS_REST_URL?.trim();
  const restToken = process.env.REDIS_REST_TOKEN?.trim();
  if (!restUrl || !restToken) return false;

  try {
    const res = await fetch(`${restUrl.replace(/\/$/, "")}/get/${encodeURIComponent(`revoked:jti:${jti}`)}`, {
      headers: { Authorization: `Bearer ${restToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(1000),
    });
    if (!res.ok) return false;
    const payload = (await res.json()) as { result?: string | null };
    if (payload.result === "1") {
      revokedJtiMap.set(jti, now + 10 * 60 * 1000);
      return true;
    }
  } catch {
    /* Non-blocking check */
  }
  return false;
}

function getSessionSecret() {
  const value = process.env.SESSION_SECRET?.trim();
  if (!value || (process.env.NODE_ENV === "production" && value.length < 32)) {
    throw new Error("SESSION_SECRET phải được cấu hình trong biến môi trường (tối thiểu 32 ký tự ở production).");
  }
  return value;
}

function sign(payload: string) {
  return createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
}

function verifySignedToken(token: string): AdminSession | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature || encoded.length > 2048 || signature.length > 128) return null;

  try {
    const payloadStr = Buffer.from(encoded, "base64url").toString("utf8");
    const actual = Buffer.from(signature);
    const expected = Buffer.from(sign(payloadStr));
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return null;
    }

    if (!payloadStr.startsWith("{")) return null;
    const parsed = JSON.parse(payloadStr) as Partial<AdminSession>;
    const exp = Number(parsed.exp);
    if (
      typeof parsed.email !== "string" ||
      !parsed.email ||
      parsed.role !== "SUPER_ADMIN" ||
      typeof parsed.jti !== "string" ||
      parsed.jti.length < 16 ||
      !Number.isFinite(exp) ||
      exp < Date.now()
    ) {
      return null;
    }
    return { email: parsed.email, role: parsed.role, exp, jti: parsed.jti };
  } catch {
    return null;
  }
}

export async function verifyAdminCredentials(email: string, password: string) {
  const expectedEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const encoded = process.env.ADMIN_PASSWORD_HASH?.trim();

  if (!expectedEmail || !encoded?.startsWith("scrypt$")) {
    await scryptAsync(password, DUMMY_SALT, 64);
    return false;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const expectedEmailBuf = Buffer.from(expectedEmail, "utf8");
  const actualEmailBuf = Buffer.from(normalizedEmail, "utf8");
  const emailMatches =
    expectedEmailBuf.length === actualEmailBuf.length && timingSafeEqual(expectedEmailBuf, actualEmailBuf);

  const [, salt, expected] = encoded.split("$");
  if (!salt || !expected) {
    await scryptAsync(password, DUMMY_SALT, 64);
    return false;
  }

  const actual = (await scryptAsync(password, emailMatches ? salt : DUMMY_SALT, 64)) as Buffer;
  const expectedBuffer = Buffer.from(expected, "hex");
  const passwordMatches = actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
  return emailMatches && passwordMatches;
}

function buildSignedAdminToken(email: string, role: AdminRole = "SUPER_ADMIN") {
  const exp = Date.now() + ADMIN_SESSION_TTL_MS;
  const payload = JSON.stringify({
    email: email.trim().toLowerCase(),
    role,
    exp,
    jti: randomBytes(16).toString("hex"),
  });
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  return { token: `${encoded}.${sign(payload)}`, expires: new Date(exp) };
}

export async function createAdminSession(email: string, role: AdminRole = "SUPER_ADMIN") {
  const { token, expires } = buildSignedAdminToken(email, role);
  const store = await cookies();
  store.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires,
  });
}

// Fix P0 (RFC 6265bis): chỉ xóa tại `path: "/"` đúng với lúc tạo `__Host-ht_admin_session` + thu hồi jti ở phía server
export async function clearAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  const currentToken = store.get(ADMIN_COOKIE_NAME)?.value ?? store.get(LEGACY_COOKIE_NAME)?.value;
  const currentSession = currentToken ? verifySignedToken(currentToken) : null;
  if (currentSession) {
    await revokeSessionJti(currentSession.jti, currentSession.exp);
  }

  const names = Array.from(new Set([ADMIN_COOKIE_NAME, LEGACY_COOKIE_NAME]));
  for (const name of names) {
    store.set(name, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
  }
  return currentSession;
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return null;
  const session = verifySignedToken(token);
  if (!session) return null;
  if (await isSessionJtiRevoked(session.jti)) return null;
  return session;
}

export async function requireAdminSession(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session || session.role !== "SUPER_ADMIN") {
    redirect("/admin/login");
  }
  return session;
}

// RBAC Guard dành riêng cho REST API `/api/admin/*` — trả 401/403 kèm Cache-Control: no-store
export async function requireSuperAdminApi(): Promise<
  { ok: true; session: AdminSession } | { ok: false; response: NextResponse }
> {
  const session = await getAdminSession();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Chưa đăng nhập quản trị (HTTP-Only session cookie bị thiếu, hết hạn hoặc đã đăng xuất)." },
        {
          status: 401,
          headers: { "Cache-Control": "no-store, private", "Cloudflare-CDN-Cache-Control": "no-store" },
        },
      ),
    };
  }
  if (session.role !== "SUPER_ADMIN") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Không đủ quyền RBAC (yêu cầu role SUPER_ADMIN)." },
        {
          status: 403,
          headers: { "Cache-Control": "no-store, private", "Cloudflare-CDN-Cache-Control": "no-store" },
        },
      ),
    };
  }
  return { ok: true, session };
}
