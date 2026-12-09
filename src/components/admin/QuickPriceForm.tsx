"use client";

import { useActionState, useState } from "react";
import { quickPriceAction, type AdminActionState } from "@/app/admin/actions";

const INITIAL_STATE: AdminActionState = { ok: false, message: "" };

export function QuickPriceForm({ id, price }: { id: string; price: number }) {
  const [state, action, pending] = useActionState(quickPriceAction, INITIAL_STATE);
  const [retryingCache, setRetryingCache] = useState(false);
  const [retryResult, setRetryResult] = useState<{ ok: boolean; text: string } | null>(null);

  const needsCacheRetry = Boolean(state.dbSaved && state.cacheRefreshed === false && !retryResult?.ok);

  const handleRetryCache = async () => {
    setRetryingCache(true);
    setRetryResult(null);
    try {
      const response = await fetch("/api/admin/cache/revalidate", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slugs: state.retrySlugs ?? [] }),
      });
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (response.ok && payload.ok) {
        setRetryResult({ ok: true, text: payload.message || "Đã làm mới lại bản công khai thành công." });
      } else {
        setRetryResult({ ok: false, text: payload.error || "Thử làm mới cache vẫn chưa thành công." });
      }
    } catch {
      setRetryResult({ ok: false, text: "Lỗi kết nối khi thử làm mới cache." });
    } finally {
      setRetryingCache(false);
    }
  };

  return (
    <form action={action} className="mt-3 space-y-1.5">
      <div className="flex max-w-sm items-center gap-2">
        <input type="hidden" name="id" value={id} />
        <label className="sr-only" htmlFor={`price-${id}`}>
          Giá thuê mới
        </label>
        <input
          id={`price-${id}`}
          name="basePrice"
          type="number"
          min="1"
          step="50000"
          defaultValue={price}
          className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#E6E3DC] bg-white px-3 text-sm text-[#161B19] outline-none focus:border-[#1B5E4B]"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-10 shrink-0 rounded-xl bg-[#1B5E4B] px-4 text-xs font-bold text-white transition-colors hover:bg-[#144B3B] disabled:opacity-50"
        >
          {pending ? "Lưu…" : "Sửa giá"}
        </button>
      </div>
      {state.message && (
        <div className="flex flex-wrap items-center gap-2">
          <p
            role="status"
            className={`text-xs font-semibold ${
              needsCacheRetry ? "text-amber-800" : state.ok ? "text-[#1B5E4B]" : "text-red-700"
            }`}
          >
            {retryResult ? retryResult.text : state.message}
          </p>
          {needsCacheRetry && (
            <button
              type="button"
              disabled={retryingCache}
              onClick={() => void handleRetryCache()}
              className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-50"
            >
              {retryingCache ? "Đang làm mới…" : "Thử làm mới cache"}
            </button>
          )}
        </div>
      )}
    </form>
  );
}
