"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const LazyToaster = dynamic(() => import("sonner").then((mod) => mod.Toaster), {
  ssr: false,
});

// Chỉ nạp sonner sau khi trình duyệt rảnh hoặc người dùng có tương tác đầu tiên để không tăng TBT khi hydrate
export function DeferredToaster() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let activated = false;
    const activate = () => {
      if (activated) return;
      activated = true;
      setReady(true);
    };

    const events = ["pointerdown", "keydown", "click"] as const;
    for (const ev of events) {
      window.addEventListener(ev, activate, { passive: true, once: true });
    }

    let idleId: number | undefined;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(activate, { timeout: 3500 });
    } else {
      timerId = setTimeout(activate, 2500);
    }

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, activate);
      }
      if (idleId !== undefined && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timerId !== undefined) clearTimeout(timerId);
    };
  }, []);

  if (!ready) return null;
  return <LazyToaster position="top-center" richColors closeButton />;
}
