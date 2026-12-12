import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  iconLeft?: ReactNode;
}

export function Input({
  id,
  label,
  error,
  hint,
  iconLeft,
  className,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#F4F5F7]">
          {label}
        </label>
      ) : null}
      <div className="relative flex items-center">
        {iconLeft ? (
          <span className="pointer-events-none absolute left-3 text-[#969DA6]" aria-hidden="true">
            {iconLeft}
          </span>
        ) : null}
        <input
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={cn(
            "h-10 w-full rounded-lg border bg-[#1C1F23] px-3 text-sm text-[#F4F5F7] placeholder:text-[#969DA6]",
            "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]",
            error ? "border-[#EF4444]" : "border-[#363B42] hover:border-[#454C55]",
            iconLeft ? "pl-9" : "",
            className
          )}
          {...props}
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-[#969DA6]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
