import type { ReactNode } from "react";

// Server Component thuần — GPU translate3d CSS animation, không tốn JS client
export function MarqueeTicker({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`group/marquee relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_7%,black_93%,transparent)] ${className ?? ""}`}
    >
      <div className="editorial-marquee-track flex w-max items-center gap-8 group-hover/marquee:[animation-play-state:paused]">
        <div className="flex shrink-0 items-center gap-8">{children}</div>
        <div aria-hidden="true" className="flex shrink-0 items-center gap-8">
          {children}
        </div>
      </div>
    </div>
  );
}
