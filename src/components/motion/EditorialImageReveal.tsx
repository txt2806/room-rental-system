"use client";

import type { ReactNode } from "react";
import * as m from "motion/react-m";

// Editorial reveal nhẹ chỉ dùng GPU transform/opacity khi cuộn tới — không đo layout đồng bộ lúc mount
export function EditorialImageReveal({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
  parallaxPx?: number;
}) {
  return (
    <m.div
      initial={{ opacity: 0.9, scale: 0.985 }}
      whileInView={{ opacity: 1, scale: 1 }}
      viewport={{ once: true, amount: "some" }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      className={`relative overflow-hidden ${className ?? ""}`}
    >
      <div className="relative h-full w-full">{children}</div>
    </m.div>
  );
}
