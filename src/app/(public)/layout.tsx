import { getSiteSettings } from "@/lib/repository";
import { Header } from "@/components/public/Header";
import { SavedProvider } from "@/components/public/SavedProvider";

// Không nạp MotionRoot ở layout gốc để /map và /rooms/[slug] đạt 0 KB motion trên critical path
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSiteSettings();
  const headerSettings = {
    brandName: settings.brandName,
    phone: settings.phone,
    zalo: settings.zalo,
    messenger: settings.messenger,
  };
  return (
    <SavedProvider>
      <a href="#main-content" className="skip-link">
        Đi tới nội dung chính
      </a>
      <Header settings={headerSettings} />
      {children}
    </SavedProvider>
  );
}
