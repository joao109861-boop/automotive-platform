import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  iconLeft?: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-[#FF6B00] text-[#121416] hover:bg-[#FF9140] font-semibold border border-transparent",
  secondary:
    "bg-[#282C31] text-[#F4F5F7] hover:bg-[#30353B] border border-[#363B42]",
  outline:
    "bg-transparent text-[#F4F5F7] border border-[#454C55] hover:border-[#FF9140] hover:text-[#FF9140]",
  ghost: "bg-transparent text-[#969DA6] hover:bg-[#282C31] hover:text-[#F4F5F7] border border-transparent",
  danger: "bg-[#EF4444] text-[#121416] hover:bg-[#F87171] font-semibold border border-transparent"
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-md",
  md: "h-10 px-4 text-sm gap-2 rounded-lg",
  lg: "h-11 px-5 text-sm gap-2 rounded-lg"
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  iconLeft,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121416]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : iconLeft}
      {children}
    </button>
  );
}
