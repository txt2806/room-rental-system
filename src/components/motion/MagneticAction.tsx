"use client";

import type { ReactNode } from "react";
import * as m from "motion/react-m";

// Tactile spring press — lightweight m.div (zero pointer reflow measurement)
export function MagneticAction({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
}) {
  return (
    <m.div
      whileHover={{ y: -2, scale: 1.015 }}
      whileTap={{ scale: 0.965 }}
      transition={{ type: "spring", stiffness: 420, damping: 26 }}
      className={`inline-block ${className ?? ""}`}
    >
      {children}
    </m.div>
  );
}
