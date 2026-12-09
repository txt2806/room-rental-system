"use client";

import type { ReactNode } from "react";
import * as m from "motion/react-m";

// Chỉ dùng transform & opacity (GPU-only, ngắn gọn 420ms tránh kéo dài lê thê khi cuộn)
export function AnimatedReveal({
  children,
  className,
  y = 14,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  y?: number;
  delay?: number;
  blur?: boolean;
}) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{ duration: 0.44, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </m.div>
  );
}
