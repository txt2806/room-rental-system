"use client";

import { useActionState, useEffect, useState } from "react";
import { loginAction } from "@/app/admin/actions";
import { SubmitButton } from "./SubmitButton";
import { TurnstileWidget } from "./TurnstileWidget";

export function LoginForm({
  turnstileSiteKey = "",
  turnstileConfigError = null,
}: {
  turnstileSiteKey?: string;
  turnstileConfigError?: string | null;
}) {
  const [state, action] = useActionState(loginAction, { ok: false, message: "" });
  const [resetNonce, setResetNonce] = useState(0);

  // Mỗi lần loginAction trả về lỗi, reset Turnstile token (token chỉ dùng được 1 lần)
  useEffect(() => {
    if (!state.ok && state.message) {
      setResetNonce((prev) => prev + 1);
    }
  }, [state]);

  return (
    <form action={action} className="space-y-5">
      {turnstileConfigError && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium leading-5 text-amber-950"
        >
          {turnstileConfigError}
        </div>
      )}
      <label className="block text-sm font-bold text-[#161B19]">
        Email quản trị
        <input
          name="email"
          type="email"
          required
          autoComplete="username"
          className="mt-2 w-full rounded-2xl border border-[#E6E3DC] bg-white px-4 py-3 font-normal text-[#161B19] outline-none focus:border-[#1B5E4B]"
        />
      </label>
      <label className="block text-sm font-bold text-[#161B19]">
        Mật khẩu
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="current-password"
          className="mt-2 w-full rounded-2xl border border-[#E6E3DC] bg-white px-4 py-3 font-normal text-[#161B19] outline-none focus:border-[#1B5E4B]"
        />
      </label>
      <TurnstileWidget siteKey={turnstileSiteKey} action="admin_login" resetNonce={resetNonce} />
      {state.message && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">
          {state.message}
        </p>
      )}
      <SubmitButton>Đăng nhập quản trị</SubmitButton>
    </form>
  );
}
