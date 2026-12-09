"use client";

import type { ReactNode } from "react";
import * as m from "motion/react-m";

// Một khoảnh khắc reveal duy nhất cho banner — GPU-only transform & opacity, không lồng nhiều whileInView
export function ScrollScaleShowcase({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <m.div
      initial={{ opacity: 0.94, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </m.div>
  );
}
