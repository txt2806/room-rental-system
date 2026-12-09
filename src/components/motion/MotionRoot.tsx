"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";

// Nạp bất đồng bộ domAnimation ngay sau first paint (double rAF ~32ms) để giữ LCP/TBT bằng 0
// nhưng đã sẵn sàng hoàn toàn TRƯỚC khi người dùng lăn chuột (loại bỏ triệt để hiện tượng giật ở cú cuộn đầu tiên)
const loadMotionFeatures = () =>
  new Promise<typeof import("./motion-features").default>((resolve) => {
    if (typeof window === "undefined") {
      void import("./motion-features").then((mod) => resolve(mod.default));
      return;
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        void import("./motion-features").then((mod) => resolve(mod.default));
      });
    });
  });

export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
