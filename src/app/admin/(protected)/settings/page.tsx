import { SettingsForm } from "@/components/admin/SettingsForm";
import { getSiteSettings, isDatabaseConfigured } from "@/lib/repository";

export default async function SettingsPage() {
  const settings = await getSiteSettings();
  return (
    <>
      <p className="text-xs font-extrabold uppercase tracking-[.18em] text-forest">Toàn hệ thống</p>
      <h1 className="mt-2 font-display text-4xl font-bold tracking-tight">Thông tin liên hệ</h1>
      <p className="mb-7 mt-3 max-w-2xl text-stone-600">
        Mọi CTA Gọi, Zalo và Messenger trên website sử dụng cấu hình này.
        {!isDatabaseConfigured ? " Chưa kết nối DATABASE_URL." : ""}
      </p>
      <SettingsForm settings={settings} />
    </>
  );
}
