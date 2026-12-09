"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ShieldCheck, ShieldAlert } from "lucide-react";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement | string,
        options: {
          sitekey: string;
          action?: string;
          theme?: "light" | "dark" | "auto";
          language?: string;
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

const SCRIPT_ID = "cf-turnstile-api-script";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileWidgetProps {
  /** Site key công khai truyền từ Server Component ở runtime để dùng 1 image duy nhất cho mọi môi trường */
  siteKey?: string;
  action: string;
  /** Tăng giá trị này mỗi khi form submit thất bại để tự động reset token dùng 1 lần */
  resetNonce: number;
  onTokenChange?: (token: string) => void;
}

export function TurnstileWidget({ siteKey: siteKeyProp, action, resetNonce, onTokenChange }: TurnstileWidgetProps) {
  const siteKey = (siteKeyProp ?? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "").trim();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "verified" | "error">("loading");
  const fieldId = useId();

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;

    const mountWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current) return;

      setStatus("ready");
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        action,
        theme: "light",
        language: "vi",
        callback: (issuedToken) => {
          if (cancelled) return;
          setToken(issuedToken);
          setStatus("verified");
          onTokenChangeRef.current?.(issuedToken);
        },
        "expired-callback": () => {
          if (cancelled) return;
          setToken("");
          setStatus("ready");
          onTokenChangeRef.current?.("");
        },
        "error-callback": () => {
          if (cancelled) return;
          setToken("");
          setStatus("error");
          onTokenChangeRef.current?.("");
        },
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement("script");
        script.id = SCRIPT_ID;
        script.src = SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }

      const handleLoad = () => mountWidget();
      const handleError = () => {
        if (!cancelled) setStatus("error");
      };

      script.addEventListener("load", handleLoad);
      script.addEventListener("error", handleError);

      // Polling fallback nhẹ nếu script đã load xong trước khi gắn listener
      const poll = window.setInterval(() => {
        if (window.turnstile) {
          window.clearInterval(poll);
          mountWidget();
        }
      }, 200);

      return () => {
        cancelled = true;
        window.clearInterval(poll);
        script?.removeEventListener("load", handleLoad);
        script?.removeEventListener("error", handleError);
        if (widgetIdRef.current && window.turnstile) {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
      };
    }

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [action, siteKey]);

  // Reset single-use Turnstile token sau mỗi lần submit lỗi
  useEffect(() => {
    if (!siteKey || resetNonce === 0) return;
    setToken("");
    setStatus("ready");
    onTokenChangeRef.current?.("");
    if (widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetNonce, siteKey]);

  if (!siteKey) return null;

  return (
    <div className="space-y-2 rounded-2xl border border-[#E6E3DC] bg-white/80 p-3">
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#59635F]">
        <span className="inline-flex items-center gap-1.5">
          {status === "error" ? (
            <ShieldAlert className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5 text-[#1B5E4B]" aria-hidden="true" />
          )}
          Bảo vệ chống bot Cloudflare Turnstile
        </span>
        {status === "verified" && (
          <span className="rounded-full bg-[#EAF4F0] px-2 py-0.5 text-[11px] font-bold text-[#1B5E4B]">
            Đã xác minh
          </span>
        )}
      </div>
      <div ref={containerRef} className="min-h-[65px]" />
      <input id={fieldId} type="hidden" name="cf-turnstile-response" value={token} readOnly />
      {status === "error" && (
        <p className="text-xs font-medium text-red-700">
          Không tải được xác minh Cloudflare. Hãy tắt trình chặn script hoặc tải lại trang.
        </p>
      )}
    </div>
  );
}
