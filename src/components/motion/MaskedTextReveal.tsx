"use client";

import type { ReactNode } from "react";
import * as m from "motion/react-m";

// Editorial reveal ngắn & mượt (y: 16px thay vì 100% để không tạo khoảng trắng rỗng trước khi lộ)
export function MaskedTextReveal({
  children,
  className,
  delay = 0,
  immediate = false,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  immediate?: boolean;
}) {
  if (immediate) {
    return <div className={`overflow-hidden pb-1.5 -mb-1.5 ${className ?? ""}`}>{children}</div>;
  }

  return (
    <div className={`overflow-hidden pb-1.5 -mb-1.5 ${className ?? ""}`}>
      <m.div
        initial={{ y: 16, opacity: 0 }}
        whileInView={{ y: 0, opacity: 1 }}
        viewport={{ once: true, amount: "some" }}
        transition={{
          duration: 0.45,
          delay,
          ease: [0.22, 1, 0.36, 1],
        }}
      >
        {children}
      </m.div>
    </div>
  );
}
