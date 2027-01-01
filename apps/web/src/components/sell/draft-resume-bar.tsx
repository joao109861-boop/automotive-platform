"use client";

import Image from "next/image";
import { CarFront, Clock, Play, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { AutoStudioDraftSummary } from "@/components/autostudio/autostudio-workspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

interface DraftResumeBarProps {
  drafts: readonly AutoStudioDraftSummary[];
  activeDraftId: string | null;
  locale: SupportedLocale;
  onResumeDraft: (draftId: string) => void;
  onDeleteDraft: (draftId: string) => Promise<void>;
  onStartNew: () => void;
  busy?: boolean;
}

function formatUpdatedLabel(iso: string, locale: SupportedLocale): string {
  try {
    return new Date(iso).toLocaleString(locale === "es-PY" ? "es-PY" : "pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return iso;
  }
}

export function DraftResumeBar({
  drafts,
  activeDraftId,
  locale,
  onResumeDraft,
  onDeleteDraft,
  onStartNew,
  busy = false
}: DraftResumeBarProps) {
  const isEs = locale === "es-PY";
  const [confirmTarget, setConfirmTarget] = useState<AutoStudioDraftSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openDrafts = drafts.filter((d) => d.status !== "published");
  if (openDrafts.length === 0) return null;

  async function handleConfirmDelete() {
    if (!confirmTarget) return;
    setDeleting(true);
    try {
      await onDeleteDraft(confirmTarget.id);
      setConfirmTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section
      aria-label={isEs ? "Continuar borrador" : "Continuar rascunho"}
      data-testid="sell-draft-resume-bar"
      className="rounded-xl border border-[#363B42] bg-[#181B20] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[#F3F4F6]">
            {isEs ? "Continuar borrador" : "Continuar rascunho"}
          </h2>
          <Badge variant="default">{openDrafts.length}</Badge>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onStartNew}
          disabled={busy}
          data-testid="sell-resume-bar-new-btn"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {isEs ? "Nuevo anuncio" : "Novo anúncio"}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {openDrafts.slice(0, 6).map((draft) => {
          const isCurrent = draft.id === activeDraftId;
          const stepNum = Math.min(5, Math.max(1, draft.wizardStep ?? 1));
          const subtitle =
            draft.vehicleSummary?.configurationSummary ??
            `${draft.vehicleSummary?.manufactureYear ?? ""}/${draft.vehicleSummary?.modelYear ?? ""}`;
          return (
            <div
              key={draft.id}
              data-testid={`sell-draft-chip-${draft.id}`}
              className={`flex items-center gap-3 rounded-lg border p-2.5 transition ${
                isCurrent
                  ? "border-[#F97316] bg-[#F97316]/10"
                  : "border-[#363B42] bg-[#25292F] hover:border-[#969DA6]"
              }`}
            >
              <div className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#363B42] bg-[#141619]">
                {draft.coverThumbnailUrl ? (
                  <Image
                    src={`/api/autostudio/media/${encodeURIComponent(
                      draft.coverThumbnailUrl.split("/").slice(-2, -1)[0] ?? ""
                    )}`}
                    alt={draft.title}
                    fill
                    unoptimized
                    sizes="64px"
                    className="object-cover"
                  />
                ) : (
                  <CarFront className="h-5 w-5 text-[#939BA3]" aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#F3F4F6]">{draft.title}</p>
                {subtitle && subtitle !== "/" ? (
                  <p className="truncate text-[11px] text-[#A7ADB7]">{subtitle}</p>
                ) : null}
                <p className="mt-0.5 text-[10px] text-[#939BA3]">
                  {isEs ? `Paso ${stepNum} de 5` : `Etapa ${stepNum} de 5`} ·{" "}
                  {formatUpdatedLabel(draft.updatedAt, locale)}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant={isCurrent ? "primary" : "outline"}
                  onClick={() => onResumeDraft(draft.id)}
                  disabled={busy}
                  data-testid={`sell-resume-draft-btn-${draft.id}`}
                  aria-label={isEs ? `Continuar ${draft.title}` : `Retomar ${draft.title}`}
                  className="h-8 px-2.5 text-[11px]"
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                  {isEs ? "Editar" : "Retomar"}
                </Button>
                <button
                  type="button"
                  onClick={() => setConfirmTarget(draft)}
                  disabled={busy}
                  aria-label={isEs ? `Descartar ${draft.title}` : `Descartar ${draft.title}`}
                  data-testid={`sell-delete-draft-chip-${draft.id}`}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[#939BA3] transition hover:bg-rose-500/15 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Dialog
        open={Boolean(confirmTarget)}
        onClose={() => {
          if (!deleting) setConfirmTarget(null);
        }}
        title={isEs ? "Descartar borrador" : "Descartar rascunho"}
        description={
          confirmTarget
            ? isEs
              ? `¿Deseas descartar "${confirmTarget.title}" y sus fotos temporales?`
              : `Deseja descartar "${confirmTarget.title}" e suas fotos temporárias?`
            : undefined
        }
      >
        <div className="flex justify-end gap-2 pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmTarget(null)}
            disabled={deleting}
          >
            {isEs ? "Cancelar" : "Cancelar"}
          </Button>
          <Button
            type="button"
            variant="danger"
            loading={deleting}
            onClick={() => void handleConfirmDelete()}
            data-testid="sell-confirm-delete-draft-btn"
          >
            {isEs ? "Descartar" : "Descartar"}
          </Button>
        </div>
      </Dialog>
    </section>
  );
}
