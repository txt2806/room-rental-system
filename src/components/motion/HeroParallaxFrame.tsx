import type { ReactNode } from "react";

// 100% Server Component: render LCP Hero <Image> trực tiếp trong SSR HTML không phụ thuộc hydration Client JS
export function HeroParallaxFrame({
  background,
  children,
  className,
}: {
  background: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="absolute inset-0">{background}</div>
      {children}
    </div>
  );
}
