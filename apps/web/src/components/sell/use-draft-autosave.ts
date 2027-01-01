"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AutoStudioDraftSummary } from "@/components/autostudio/autostudio-workspace";

export type AutosaveState = "idle" | "saving" | "saved" | "error" | "conflict";

export interface DraftAutosavePatchPayload {
  title?: string;
  askingPriceMinor?: number | null;
  currencyCode?: "BRL" | "PYG" | "USD";
  selectedTemplateId?: string | null;
  notes?: string | null;
  noDamagesDeclared?: boolean;
  frontTiresCondition?: string | null;
  rearTiresCondition?: string | null;
  wizardStep?: number;
  wizardPayload?: Record<string, unknown> | null;
  configurationId?: string | null;
  manufactureYear?: number;
  modelYear?: number;
  originMarketCode?: "BR" | "PY" | "JP" | "US" | "AR" | "EU";
  saleCountryCode?: "BR" | "PY";
  steeringPosition?: "LHD" | "RHD";
  steeringConversionStatus?: "original" | "converted_documented" | "converted_unverified";
  exteriorColor?: string | null;
  interiorColor?: string | null;
  currentOdometerKm?: number | null;
  odometerUnit?: "km" | "mi";
}

interface UseDraftAutosaveOptions {
  draftId: string | null;
  initialRevision: number;
  onSynced: (updated: AutoStudioDraftSummary) => void;
}

export function useDraftAutosave({
  draftId,
  initialRevision,
  onSynced
}: UseDraftAutosaveOptions) {
  const [state, setState] = useState<AutosaveState>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [conflictRevision, setConflictRevision] = useState<number | null>(null);

  const revisionRef = useRef<number>(initialRevision);
  const draftIdRef = useRef<string | null>(draftId);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<DraftAutosavePatchPayload | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const onSyncedRef = useRef(onSynced);
  const flushRef = useRef<() => Promise<boolean>>(async () => true);

  useEffect(() => {
    onSyncedRef.current = onSynced;
  }, [onSynced]);

  useEffect(() => {
    draftIdRef.current = draftId;
    revisionRef.current = initialRevision;
  }, [draftId, initialRevision]);

  const flush = useCallback(async (): Promise<boolean> => {
    const activeId = draftIdRef.current;
    const payload = pendingRef.current;
    if (!activeId || !payload || inFlightRef.current) {
      return true;
    }

    pendingRef.current = null;
    inFlightRef.current = true;
    setState("saving");
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/autostudio/drafts/${encodeURIComponent(activeId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          expectedRevision: revisionRef.current
        })
      });

      const body = (await res.json().catch(() => null)) as
        | (AutoStudioDraftSummary & {
            detail?: { code?: string; message?: string; currentRevision?: number } | string;
          })
        | null;

      if (res.status === 409) {
        const detail = typeof body?.detail === "object" && body?.detail ? body.detail : null;
        setConflictRevision(detail?.currentRevision ?? null);
        setErrorMessage(
          detail?.message ??
            "Este rascunho foi atualizado em outra aba. Recarregue antes de salvar."
        );
        setState("conflict");
        pendingRef.current = payload;
        return false;
      }

      if (!res.ok || !body || !body.id) {
        const msg =
          typeof body?.detail === "string"
            ? body.detail
            : body?.detail?.message ?? `Falha ao salvar automaticamente (HTTP ${res.status}).`;
        setErrorMessage(msg);
        setState("error");
        pendingRef.current = { ...payload, ...(pendingRef.current ?? {}) };
        return false;
      }

      revisionRef.current = body.revision ?? revisionRef.current + 1;
      setLastSavedAt(new Date().toISOString());
      setConflictRevision(null);
      setState("saved");
      onSyncedRef.current(body);
      return true;
    } catch {
      setErrorMessage("Sem conexão ao salvar. Seus dados continuam aqui — tente novamente.");
      setState("error");
      pendingRef.current = { ...payload, ...(pendingRef.current ?? {}) };
      return false;
    } finally {
      inFlightRef.current = false;
      if (pendingRef.current && draftIdRef.current) {
        timerRef.current = setTimeout(() => {
          void flushRef.current();
        }, 400);
      }
    }
  }, []);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const scheduleSave = useCallback(
    (patch: DraftAutosavePatchPayload, delayMs = 800) => {
      if (!draftIdRef.current) return;
      pendingRef.current = { ...(pendingRef.current ?? {}), ...patch };
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        void flushRef.current();
      }, delayMs);
    },
    []
  );

  const retryNow = useCallback(async (): Promise<boolean> => {
    if (timerRef.current) clearTimeout(timerRef.current);
    return flush();
  }, [flush]);

  const setSyncedRevision = useCallback((rev: number) => {
    revisionRef.current = rev;
    setConflictRevision(null);
    setErrorMessage(null);
    setState("saved");
    setLastSavedAt(new Date().toISOString());
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return {
    autosaveState: state,
    lastSavedAt,
    autosaveError: errorMessage,
    conflictRevision,
    currentRevisionRef: revisionRef,
    scheduleSave,
    flush,
    retryNow,
    setSyncedRevision
  };
}
