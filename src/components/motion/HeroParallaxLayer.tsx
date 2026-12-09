"use client";

import type { ReactNode } from "react";
import * as m from "motion/react-m";

// Giữ thẻ kính Hero luôn hiện sẵn từ SSR (initial opacity: 1), chỉ thả nhẹ 8px mượt mà
export function HeroParallaxLayer({
  children,
  className,
  delay = 0.08,
}: {
  children: ReactNode;
  className?: string;
  offset?: number;
  delay?: number;
}) {
  return (
    <m.div
      initial={{ opacity: 1, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </m.div>
  );
}
