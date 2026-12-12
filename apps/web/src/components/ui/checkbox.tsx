import { useId, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
}

export function Checkbox({ id, label, className, ...props }: CheckboxProps) {
  const generatedId = useId();
  const checkboxId = id ?? generatedId;

  return (
    <label
      htmlFor={checkboxId}
      className={cn("inline-flex cursor-pointer items-center gap-2.5 text-sm text-[#F4F5F7]", className)}
    >
      <input
        id={checkboxId}
        type="checkbox"
        className="h-4 w-4 rounded border border-[#454C55] bg-[#1C1F23] accent-[#FF6B00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
        {...props}
      />
      <span>{label}</span>
    </label>
  );
}
