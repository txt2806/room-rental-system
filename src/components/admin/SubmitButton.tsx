"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ children = "Lưu thay đổi" }: { children?: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#1B5E4B] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#144B3B] disabled:opacity-60"
      disabled={pending}
    >
      {pending ? "Đang lưu…" : children}
    </button>
  );
}
