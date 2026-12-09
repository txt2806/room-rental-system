import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/public/BrandLogo";
import { LoginForm } from "@/components/admin/LoginForm";
import { getAdminSession } from "@/lib/auth";
import { getTurnstileRuntimeState } from "@/lib/security/turnstile";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  if (await getAdminSession()) redirect("/admin");
  const { siteKey, configError } = getTurnstileRuntimeState();

  return (
    <main className="grid min-h-dvh place-items-center bg-[#1B5E4B] px-4 py-10">
      <section className="w-full max-w-md rounded-[32px] bg-[#F8F7F4] p-6 shadow-2xl md:p-9">
        <BrandLogo />
        <h1 className="mt-8 font-display text-3xl font-bold tracking-tight text-[#161B19] md:text-4xl">
          Quản trị HT Apartment
        </h1>
        <p className="mb-7 mt-2.5 text-sm leading-6 text-[#59635F]">
          Đăng nhập bảo mật bằng HTTP-Only Cookie dành riêng cho SUPER_ADMIN. Khách thuê không cần tài khoản.
        </p>
        <LoginForm turnstileSiteKey={siteKey} turnstileConfigError={configError} />
      </section>
    </main>
  );
}
