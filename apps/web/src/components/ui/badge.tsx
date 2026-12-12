import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant = "default" | "accent" | "ok" | "warning" | "error" | "synthetic";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const badgeVariants: Record<BadgeVariant, string> = {
  default: "border-[#363B42] bg-[#1C1F23] text-[#F4F5F7]",
  accent: "border-[#FF6B00]/40 bg-[#FF6B00]/15 text-[#FF9140]",
  ok: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  warning: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  error: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  synthetic: "border-sky-500/40 bg-sky-500/15 text-sky-300"
};

export function Badge({ variant = "default", className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        badgeVariants[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
