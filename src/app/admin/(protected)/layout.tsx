import Link from "next/link";
import { Building2, ExternalLink, LogOut, Plus, Settings, ShieldCheck } from "lucide-react";
import { logoutAction } from "../actions";
import { BrandLogo } from "@/components/public/BrandLogo";
import { requireAdminSession } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdminSession();

  return (
    <div className="admin-grid bg-[#F8F7F4]">
      <aside className="flex flex-col justify-between border-b border-[#E6E3DC] bg-white p-5 md:border-b-0 md:border-r md:p-6">
        <div>
          <BrandLogo />
          <div className="mt-6 rounded-2xl border border-[#1B5E4B]/15 bg-[#EAF4F0] p-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1B5E4B]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {session.role}
            </span>
            <p className="mt-1 truncate text-xs font-medium text-[#161B19]">{session.email}</p>
          </div>

          <nav aria-label="Quản trị" className="mt-6 flex gap-1.5 overflow-x-auto md:flex-col">
            <AdminLink href="/admin" icon={<Building2 size={17} />}>
              Kho phòng
            </AdminLink>
            <AdminLink href="/admin/rooms/new" icon={<Plus size={17} />}>
              Thêm phòng
            </AdminLink>
            <AdminLink href="/admin/settings" icon={<Settings size={17} />}>
              Thông tin liên hệ
            </AdminLink>
            <AdminLink href="/" icon={<ExternalLink size={17} />}>
              Xem website
            </AdminLink>
          </nav>
        </div>

        <form action={logoutAction} className="mt-6 border-t border-[#E6E3DC] pt-4 md:mt-10">
          <button
            type="submit"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-bold text-[#59635F] transition-colors hover:bg-red-50 hover:text-red-700"
          >
            <LogOut size={17} aria-hidden="true" />
            Đăng xuất
          </button>
        </form>
      </aside>

      <main className="min-w-0 p-5 md:p-10">{children}</main>
    </div>
  );
}

function AdminLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[#161B19] transition-colors hover:bg-[#EAF4F0] hover:text-[#1B5E4B]"
    >
      {icon}
      {children}
    </Link>
  );
}
