import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { Button } from "./button";

export function SkeletonCard() {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando"
      className="animate-pulse overflow-hidden rounded-xl border border-[#363B42] bg-[#282C31]"
    >
      <div className="aspect-[16/10] w-full bg-[#1C1F23]" />
      <div className="space-y-3 p-4">
        <div className="h-4 w-3/4 rounded bg-[#30353B]" />
        <div className="h-3 w-1/2 rounded bg-[#30353B]" />
        <div className="flex justify-between pt-2">
          <div className="h-5 w-1/3 rounded bg-[#30353B]" />
          <div className="h-5 w-1/4 rounded bg-[#30353B]" />
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#454C55] bg-[#1C1F23] px-6 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#282C31] text-[#FF9140]">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-[#F4F5F7]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[#969DA6]">{description}</p>
      {actionLabel && onAction ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  retryLabel = "Tentar novamente",
  onRetry
}: {
  title: string;
  description: string;
  retryLabel?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-xl border border-rose-500/40 bg-rose-950/20 px-6 py-8 text-center"
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/15 text-rose-300">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-base font-semibold text-[#F4F5F7]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[#969DA6]">{description}</p>
      {onRetry ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          iconLeft={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={onRetry}
        >
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
