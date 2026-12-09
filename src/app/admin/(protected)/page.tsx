import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense } from "react";
import { Database, Plus } from "lucide-react";
import { getContactStatsSummary, getPaginatedAdminRooms, isDatabaseConfigured } from "@/lib/repository";
import type { Room } from "@/lib/types";

const ADMIN_PAGE_SIZE = 20;

type AdminSearchParams = {
  q?: string;
  status?: string;
  publish?: string;
  page?: string;
};

const LazyPropertiesManager = dynamic(
  () => import("@/components/admin/PropertiesManager").then((mod) => mod.PropertiesManager),
  {
    loading: () => (
      <div className="mt-8 space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-stone-200/70" />
        <div className="h-36 animate-pulse rounded-3xl bg-stone-200/70" />
      </div>
    ),
  },
);

function normalizeAdminStatus(raw?: string): "ALL" | Room["status"] {
  const up = (raw ?? "").trim().toUpperCase();
  if (up === "AVAILABLE" || up === "SOON" || up === "RENTED") return up;
  return "ALL";
}

function normalizeAdminPublish(raw?: string): "ALL" | Room["publishStatus"] {
  const up = (raw ?? "").trim().toUpperCase();
  if (up === "PUBLISHED" || up === "DRAFT" || up === "ARCHIVED") return up;
  return "ALL";
}

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const statusFilter = normalizeAdminStatus(params.status);
  const publishFilter = normalizeAdminPublish(params.publish);

  const [paginated, contactStats] = await Promise.all([
    getPaginatedAdminRooms({
      q: query,
      status: statusFilter === "ALL" ? undefined : statusFilter,
      publishStatus: publishFilter === "ALL" ? undefined : publishFilter,
      page: params.page,
      pageSize: ADMIN_PAGE_SIZE,
      clampPage: true,
    }),
    getContactStatsSummary(),
  ]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#161B19] md:text-4xl">
            Quản lý kho phòng
          </h1>
          <p className="mt-1 text-sm text-[#59635F]">
            Quản trị danh sách phòng, cập nhật giá nhanh, ảnh lưu trữ cục bộ và theo dõi lượt liên hệ thực tế.
          </p>
        </div>
        <Link
          href="/admin/rooms/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#1B5E4B] px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#144B3B]"
        >
          <Plus size={18} aria-hidden="true" />
          Thêm phòng mới
        </Link>
      </div>

      {!isDatabaseConfigured && (
        <div className="mt-6 flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <Database className="shrink-0" size={20} aria-hidden="true" />
          <p>
            <strong>Chưa cấu hình cơ sở dữ liệu.</strong> Hãy thiết lập biến môi trường <code>DATABASE_URL</code> và
            chạy <code>pnpm db:up &amp;&amp; pnpm db:migrate</code> để lưu trữ PostgreSQL + PostGIS.
          </p>
        </div>
      )}

      <div className="mt-7">
        <Suspense fallback={<div className="h-48 animate-pulse rounded-3xl bg-stone-200/70" />}>
          <LazyPropertiesManager
            rooms={paginated.items}
            counts={paginated.counts}
            pagination={{
              page: paginated.page,
              pageSize: paginated.pageSize,
              total: paginated.total,
              totalPages: paginated.totalPages,
            }}
            initialFilters={{
              q: query,
              status: statusFilter,
              publish: publishFilter,
            }}
            contactStats={contactStats}
          />
        </Suspense>
      </div>
    </>
  );
}
