"use client";

import { useActionState } from "react";
import { saveSettingsAction } from "@/app/admin/actions";
import type { SiteSettings } from "@/lib/types";
import { SubmitButton } from "./SubmitButton";

export function SettingsForm({ settings }: { settings: SiteSettings }) {
  const [state, action] = useActionState(saveSettingsAction, { ok: false, message: "" });
  const fields: Array<{
    label: string;
    name: string;
    value: string | number;
    type: string;
    required: boolean;
    placeholder?: string;
  }> = [
    { label: "Tên thương hiệu", name: "brandName", value: settings.brandName, type: "text", required: true },
    { label: "Tên người môi giới", name: "brokerName", value: settings.brokerName, type: "text", required: true },
    {
      label: "Số điện thoại (tùy chọn nếu có Zalo/FB)",
      name: "phone",
      value: settings.phone,
      type: "tel",
      required: false,
      placeholder: "VD: 0987654321",
    },
    {
      label: "Số Zalo (để trống nếu không dùng)",
      name: "zalo",
      value: settings.zalo,
      type: "tel",
      required: false,
      placeholder: "VD: 0987654321",
    },
    {
      label: "Tên người dùng Messenger (để trống nếu không dùng)",
      name: "messenger",
      value: settings.messenger,
      type: "text",
      required: false,
      placeholder: "VD: htapartment",
    },
    { label: "Khu vực phục vụ", name: "serviceArea", value: settings.serviceArea, type: "text", required: true },
    {
      label: "Vĩ độ mặc định",
      name: "defaultLatitude",
      value: settings.defaultLatitude,
      type: "number",
      required: true,
    },
    {
      label: "Kinh độ mặc định",
      name: "defaultLongitude",
      value: settings.defaultLongitude,
      type: "number",
      required: true,
    },
  ];

  return (
    <form action={action} className="paper-card max-w-3xl rounded-[28px] p-5 md:p-8">
      <div className="grid gap-5 md:grid-cols-2">
        {fields.map((field) => (
          <label key={field.name} className="text-sm font-bold text-[#161B19]">
            {field.label}
            <input
              name={field.name}
              type={field.type}
              step={field.type === "number" ? "any" : undefined}
              defaultValue={String(field.value ?? "")}
              placeholder={field.placeholder}
              required={field.required}
              className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 font-normal outline-none focus:border-[#1B5E4B]"
            />
          </label>
        ))}
      </div>
      {state.message && (
        <p
          role="status"
          className={`mt-5 rounded-xl p-3 text-sm ${state.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}
        >
          {state.message}
        </p>
      )}
      <div className="mt-6">
        <SubmitButton>Cập nhật liên hệ</SubmitButton>
      </div>
    </form>
  );
}
