"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: "left" | "right";
  children: ReactNode;
  closeLabel?: string;
}

export function Drawer({
  open,
  onClose,
  title,
  side = "left",
  children,
  closeLabel = "Fechar"
}: DrawerProps) {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-black/70 backdrop-blur-xs"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`flex h-full w-80 max-w-[85vw] flex-col border-[#363B42] bg-[#1C1F23] p-5 shadow-2xl ${
          side === "right" ? "ml-auto border-l" : "mr-auto border-r"
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#363B42] pb-3">
          <h2 id={titleId} className="text-base font-semibold text-[#F4F5F7]">
            {title}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="rounded-lg border border-[#363B42] bg-[#282C31] p-1.5 text-[#969DA6] hover:text-[#F4F5F7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
