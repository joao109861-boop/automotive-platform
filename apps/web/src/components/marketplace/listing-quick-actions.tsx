"use client";

import { Check, Share2 } from "lucide-react";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

export function WhatsAppIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      <path d="M9.5 9.2c.2-.5.5-.5.8-.5h.5c.2 0 .4.1.5.4l.7 1.6c.1.2 0 .4-.1.6l-.4.5c-.1.1-.2.3-.1.5.2.4.7 1.1 1.4 1.7.7.6 1.3.9 1.7 1 .2.1.4 0 .5-.1l.6-.7c.2-.2.4-.2.6-.1l1.5.7c.3.1.4.3.4.5 0 .4-.2 1-.6 1.3-.5.4-1.2.6-2 .4-1-.2-2.2-.8-3.4-1.9-1.2-1.1-2-2.3-2.3-3.4-.2-.8 0-1.6.4-2.1z" />
    </svg>
  );
}

export function WhatsAppContactButton({
  listingId,
  listingTitle,
  isAuthenticated,
  compact = false,
  source = "marketplace",
  className = "",
  testId
}: {
  listingId: string;
  listingTitle: string;
  isAuthenticated: boolean;
  compact?: boolean;
  source?: string;
  className?: string;
  testId?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleClick() {
    setFeedback(null);
    if (!isAuthenticated) {
      const nextPath = pathname || `/marketplace/${listingId}`;
      router.push(`/auth/login?next=${encodeURIComponent(nextPath)}`);
      return;
    }

    setBusy(true);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "https://autofacil.local";
      const res = await fetch(
        `/api/listings/${encodeURIComponent(listingId)}/whatsapp-contact`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source,
            locale: locale === "es-PY" ? "es-PY" : "pt-BR",
            publicBaseUrl: origin
          })
        }
      );

      if (res.status === 401) {
        const nextPath = pathname || `/marketplace/${listingId}`;
        router.push(`/auth/login?next=${encodeURIComponent(nextPath)}`);
        return;
      }

      if (!res.ok) {
        setFeedback("Não foi possível iniciar o WhatsApp.");
        return;
      }

      const data = (await res.json()) as {
        available?: boolean;
        whatsappUrl?: string | null;
        unavailableReason?: string | null;
      };

      if (!data.available || !data.whatsappUrl) {
        setFeedback(
          data.unavailableReason ?? "WhatsApp indisponível para este anúncio."
        );
        return;
      }

      window.open(data.whatsappUrl, "_blank", "noopener,noreferrer");
    } catch {
      setFeedback("Erro ao conectar com o WhatsApp.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex flex-col">
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={busy}
        data-testid={testId ?? `whatsapp-btn-${listingId}`}
        title={
          isAuthenticated
            ? `Conversar no WhatsApp sobre ${listingTitle}`
            : "Faça login para iniciar contato via WhatsApp"
        }
        aria-label={
          isAuthenticated
            ? `Conversar no WhatsApp sobre ${listingTitle}`
            : `Entrar para conversar no WhatsApp sobre ${listingTitle}`
        }
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#FF6B00]/40 bg-transparent text-[#FF6B00] transition-colors hover:border-[#FF6B00] hover:bg-[#FF6B00]/10 hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] disabled:opacity-50 ${
          compact ? "h-8 px-2.5 text-[11px] font-medium" : "h-9 px-3.5 text-xs font-semibold"
        } ${className}`}
      >
        <WhatsAppIcon className={compact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} />
        {!compact ? <span>{busy ? "Abrindo..." : "WhatsApp"}</span> : null}
      </button>
      {feedback ? (
        <span className="mt-1 text-[10px] text-[#FF9140]" role="alert">
          {feedback}
        </span>
      ) : null}
    </div>
  );
}

export function ShareListingButton({
  listingId,
  listingTitle,
  compact = false,
  className = "",
  testId
}: {
  listingId: string;
  listingTitle: string;
  compact?: boolean;
  className?: string;
  testId?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/marketplace/${encodeURIComponent(listingId)}`
        : `/marketplace/${encodeURIComponent(listingId)}`;

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: listingTitle, url });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
    }

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      data-testid={testId ?? `share-btn-${listingId}`}
      title={copied ? "Link copiado!" : `Compartilhar ${listingTitle}`}
      aria-label={copied ? "Link copiado" : `Compartilhar ${listingTitle}`}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#363B42] bg-transparent text-[#D1D5DB] transition-colors hover:border-[#FF9140] hover:text-[#F4F5F7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] ${
        compact ? "h-8 px-2.5 text-[11px] font-medium" : "h-9 px-3.5 text-xs font-semibold"
      } ${copied ? "border-emerald-500/60 text-emerald-400" : ""} ${className}`}
    >
      {copied ? (
        <Check className={compact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} aria-hidden="true" />
      ) : (
        <Share2 className={compact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} aria-hidden="true" />
      )}
      {!compact ? <span>{copied ? "Copiado!" : "Compartilhar"}</span> : null}
    </button>
  );
}
