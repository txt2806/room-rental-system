import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

function loadEnv() {
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.join(process.cwd(), filename);
    if (!existsSync(filePath)) continue;
    for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx <= 0) continue;
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      if (!(key in process.env)) process.env[key] = val;
    }
  }
}

function makeSignedCookie(payloadObj, secret, cookieName) {
  const payload = JSON.stringify(payloadObj);
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${cookieName}=${encoded}.${sig}`;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  loadEnv();
  const baseUrl = process.env.BASE_URL || "http://127.0.0.1:3100";
  const databaseUrl = process.env.DATABASE_URL;
  const sessionSecret = process.env.SESSION_SECRET;
  assert(databaseUrl, "DATABASE_URL is required");
  assert(sessionSecret, "SESSION_SECRET is required");

  const sql = postgres(databaseUrl, { max: 2, connect_timeout: 5 });

  try {
    // 1. Áp migration 0001 idempotent trước khi test
    const migrationSql = readFileSync(
      path.join(process.cwd(), "drizzle", "0001_contact_daily_stats_unique.sql"),
      "utf8",
    );
    await sql.unsafe(migrationSql);
    console.log("PASS migration 0001 applied cleanly");

    // 2. Lấy snapshot DB hiện tại để đối chiếu sau khi bắn 5 endpoint admin trái phép
    const beforeRooms = await sql`
      SELECT id, code, slug, title, base_price, status, updated_at
      FROM rooms
      ORDER BY id ASC
    `;
    const sampleRoomId = beforeRooms[0]?.id || "00000000-0000-0000-0000-000000000001";

    const cookieNames = ["__Host-ht_admin_session", "ht_admin_session"];
    const expiredCookies = cookieNames
      .map((name) =>
        makeSignedCookie(
          {
            email: process.env.ADMIN_EMAIL || "admin@test.local",
            role: "SUPER_ADMIN",
            exp: Date.now() - 60_000,
            jti: randomBytes(16).toString("hex"),
          },
          sessionSecret,
          name,
        ),
      )
      .join("; ");

    const invalidSigCookies = cookieNames
      .map((name) =>
        makeSignedCookie(
          {
            email: process.env.ADMIN_EMAIL || "admin@test.local",
            role: "SUPER_ADMIN",
            exp: Date.now() + 600_000,
            jti: randomBytes(16).toString("hex"),
          },
          "wrong-secret-for-tampering-test",
          name,
        ),
      )
      .join("; ");

    const dummyBody = JSON.stringify({
      code: "HACK-999",
      slug: "hack-999",
      title: "Unauthorized room test",
      shortDescription: "Unauthorized short desc",
      description: "Unauthorized description long enough for validation check.",
      status: "AVAILABLE",
      publishStatus: "PUBLISHED",
      areaSqm: 20,
      maxOccupants: 2,
      basePrice: 1_000_000,
      depositMonths: 1,
      address: "Test address 123",
      district: "Test district",
      city: "Test city",
      latitude: 21.0,
      longitude: 105.8,
      images: ["/hero-room.jpg"],
      electricity: 3500,
      water: 100000,
      service: 100000,
    });

    const cases = [
      { label: "GET /api/admin/rooms", method: "GET", url: `${baseUrl}/api/admin/rooms` },
      { label: "POST /api/admin/rooms", method: "POST", url: `${baseUrl}/api/admin/rooms`, body: dummyBody },
      { label: "GET /api/admin/rooms/[id]", method: "GET", url: `${baseUrl}/api/admin/rooms/${sampleRoomId}` },
      { label: "PUT /api/admin/rooms/[id]", method: "PUT", url: `${baseUrl}/api/admin/rooms/${sampleRoomId}`, body: dummyBody },
      { label: "DELETE /api/admin/rooms/[id]", method: "DELETE", url: `${baseUrl}/api/admin/rooms/${sampleRoomId}` },
    ];

    const authModes = [
      { name: "missing-cookie", cookie: null },
      { name: "expired-cookie", cookie: expiredCookies },
      { name: "invalid-signature", cookie: invalidSigCookies },
    ];

    for (const mode of authModes) {
      for (const testCase of cases) {
        const headers = {
          "Content-Type": "application/json",
          "X-Forwarded-For": `10.99.0.${authModes.indexOf(mode) + 1}`,
        };
        if (mode.cookie) headers.Cookie = mode.cookie;
        const res = await fetch(testCase.url, {
          method: testCase.method,
          headers,
          body: testCase.body,
        });
        assert(res.status === 401, `${testCase.label} [${mode.name}] expected 401, got ${res.status}`);
      }
      console.log(`PASS 5/5 admin endpoints returned 401 for [${mode.name}]`);
    }

    const afterRooms = await sql`
      SELECT id, code, slug, title, base_price, status, updated_at
      FROM rooms
      ORDER BY id ASC
    `;
    assert(
      JSON.stringify(beforeRooms) === JSON.stringify(afterRooms),
      "Database rooms table changed after unauthorized requests!",
    );
    console.log("PASS rooms table 100% unchanged after 15 unauthorized attempts");

    // 3. Kiểm thử concurrent POST /api/contact-events (cả room_id != NULL và room_id = NULL) — múi giờ Asia/Ho_Chi_Minh
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const [tempRoom] = await sql`
      INSERT INTO rooms (
        code, slug, title, short_description, description,
        status, publish_status, area_sqm, max_occupants, base_price, deposit_months,
        address, district, city, latitude, longitude, location
      )
      VALUES (
        'TMP-999', 'tmp-contact-test-room', 'Temp test room', 'Temp test short description',
        'Temp test description long enough to satisfy checks.',
        'AVAILABLE', 'DRAFT', 20, 2, 3000000, 1,
        'Temp address', 'Temp district', 'Temp city', 21.0, 105.8,
        ST_SetSRID(ST_MakePoint(105.8, 21.0), 4326)
      )
      RETURNING id
    `;

    // Ghi nhận tổng toàn cục trước khi test để khôi phục sạch sau khi xong
    const [globalBefore] = await sql`
      SELECT id, count FROM contact_daily_stats
      WHERE room_id IS NULL AND channel = 'messenger' AND day = ${today}
    `;
    const baseGlobalCount = globalBefore?.count ?? 0;

    // Bắn 5 request ĐỒNG THỜI cho roomId tạm + 5 request ĐỒNG THỜI cho roomId = null
    const roomBurst = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        fetch(`${baseUrl}/api/contact-events`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Forwarded-For": `10.88.1.${idx + 1}`,
          },
          body: JSON.stringify({ roomId: tempRoom.id, channel: "messenger" }),
        }),
      ),
    );
    for (const r of roomBurst) assert(r.status === 202, `Expected 202, got ${r.status}`);

    const globalBurst = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        fetch(`${baseUrl}/api/contact-events`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Forwarded-For": `10.88.2.${idx + 1}`,
          },
          body: JSON.stringify({ roomId: null, channel: "messenger" }),
        }),
      ),
    );
    for (const r of globalBurst) assert(r.status === 202, `Expected 202, got ${r.status}`);

    const roomStatsRows = await sql`
      SELECT id, count FROM contact_daily_stats
      WHERE room_id = ${tempRoom.id}::uuid AND channel = 'messenger' AND day = ${today}
    `;
    assert(roomStatsRows.length === 1, `Expected 1 row for room stats, got ${roomStatsRows.length}`);
    assert(roomStatsRows[0].count === 5, `Expected count=5 for room stats, got ${roomStatsRows[0].count}`);

    const globalStatsRows = await sql`
      SELECT id, count FROM contact_daily_stats
      WHERE room_id IS NULL AND channel = 'messenger' AND day = ${today}
    `;
    assert(globalStatsRows.length === 1, `Expected 1 row for global stats, got ${globalStatsRows.length}`);
    assert(
      globalStatsRows[0].count === baseGlobalCount + 5,
      `Expected count=${baseGlobalCount + 5} for global stats, got ${globalStatsRows[0].count}`,
    );
    console.log("PASS concurrent contact-events (5 room + 5 global): 0 duplicate rows, exact atomic counts");

    // 4. Kiểm thử xóa phòng khi đang tồn tại đồng thời dòng room_id = tempRoom.id và room_id IS NULL (cùng channel & day)
    await sql`DELETE FROM rooms WHERE id = ${tempRoom.id}::uuid`;

    const afterDeleteGlobal = await sql`
      SELECT id, count FROM contact_daily_stats
      WHERE room_id IS NULL AND channel = 'messenger' AND day = ${today}
    `;
    assert(afterDeleteGlobal.length === 1, "Duplicate global rows after room delete!");
    assert(
      afterDeleteGlobal[0].count === baseGlobalCount + 10,
      `Expected merged global count=${baseGlobalCount + 10}, got ${afterDeleteGlobal[0].count}`,
    );
    console.log("PASS room deletion merged contact_daily_stats into room_id IS NULL without 23505 conflict");

    // Dọn sạch số liệu test để không làm bẩn DB thực tế
    if (globalBefore) {
      await sql`
        UPDATE contact_daily_stats SET count = ${baseGlobalCount}
        WHERE id = ${globalBefore.id}::uuid
      `;
    } else {
      await sql`
        DELETE FROM contact_daily_stats
        WHERE room_id IS NULL AND channel = 'messenger' AND day = ${today}
      `;
    }
    console.log("ALL ADMIN AUTH & CONTACT STATS VERIFICATION CHECKS PASSED!");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
