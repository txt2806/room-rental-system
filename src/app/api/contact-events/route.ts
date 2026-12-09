import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { contactDailyStats } from "@/db/schema";
import {
  RATE_LIMITERS,
  buildRateLimitHeaders,
  consumeRateLimit,
  rateLimitExceededResponse,
} from "@/lib/security";

const schema = z.object({
  roomId: z.string().uuid().nullable().optional(),
  channel: z.enum(["phone", "zalo", "messenger"]),
});

export async function POST(request: Request) {
  const rl = await consumeRateLimit(request, RATE_LIMITERS.contactEventLimiter);
  if (!rl.allowed) return rateLimitExceededResponse(rl);
  const rlHeaders = {
    "Cache-Control": "no-store, private",
    "Cloudflare-CDN-Cache-Control": "no-store",
    ...buildRateLimitHeaders(rl),
  };

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400, headers: rlHeaders });

  if (db) {
    const roomId = parsed.data.roomId || null;
    const channel = parsed.data.channel;
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

    // Cộng dồn nguyên tử 1 câu lệnh INSERT ... ON CONFLICT DO UPDATE (khớp 2 partial unique index cho room_id IS NOT NULL & IS NULL)
    const upsertQuery = roomId
      ? db
          .insert(contactDailyStats)
          .values({ roomId, channel, day, count: 1 })
          .onConflictDoUpdate({
            target: [contactDailyStats.roomId, contactDailyStats.channel, contactDailyStats.day],
            targetWhere: sql`${contactDailyStats.roomId} IS NOT NULL`,
            set: { count: sql`${contactDailyStats.count} + 1` },
          })
      : db
          .insert(contactDailyStats)
          .values({ roomId: null, channel, day, count: 1 })
          .onConflictDoUpdate({
            target: [contactDailyStats.channel, contactDailyStats.day],
            targetWhere: sql`${contactDailyStats.roomId} IS NULL`,
            set: { count: sql`${contactDailyStats.count} + 1` },
          });

    await upsertQuery.catch((error) => console.error("contact metric", error));
  }

  return NextResponse.json({ ok: true }, { status: 202, headers: rlHeaders });
}
