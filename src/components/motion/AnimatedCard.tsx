"use client";

import type { ReactNode } from "react";
import * as m from "motion/react-m";

// Client wrapper chỉ bọc {children} — hàng đầu 4 thẻ Desktop (index < 4) luôn hiển thị ngay từ SSR (không nháy opacity: 0)
export function AnimatedCard({
  children,
  index = 0,
  className,
}: {
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  const delay = Math.min((index % 4) * 0.045, 0.16);

  return (
    <m.div
      className={`relative ${className ?? ""}`}
      initial={index < 4 ? false : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3 }}
      viewport={{ once: true, amount: "some" }}
      transition={{
        opacity: { duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] },
        y: { duration: 0.44, delay, ease: [0.22, 1, 0.36, 1] },
      }}
    >
      {children}
    </m.div>
  );
}
