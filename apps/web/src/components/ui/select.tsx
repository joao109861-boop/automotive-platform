import { useId, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: readonly SelectOption[];
}

export function Select({ id, label, options, className, ...props }: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={selectId} className="block text-xs font-medium text-[#F4F5F7]">
          {label}
        </label>
      ) : null}
      <select
        id={selectId}
        className={cn(
          "h-10 w-full rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 text-sm text-[#F4F5F7]",
          "hover:border-[#454C55] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]",
          className
        )}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-[#1C1F23] text-[#F4F5F7]">
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
