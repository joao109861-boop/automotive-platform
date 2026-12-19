"use client";

import { useRouter } from "next/navigation";
import { KeyRound, Lock, ScanFace, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { createPlatformAuthClient } from "@automotive-platform/authentication/client";
import { FaceCameraModal } from "@/components/auth/face-camera-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export interface AdminSecurityStatus {
  hasPin: boolean;
  hasPasskey: boolean;
  isElevated: boolean;
  elevatedUntil: string | null;
  failedAttempts: number;
  lockedUntil: string | null;
  lastMethod: string | null;
}

export function AdminStepupGate({
  initialStatus,
  adminEmail
}: {
  initialStatus: AdminSecurityStatus;
  adminEmail: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<AdminSecurityStatus>(initialStatus);
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [busy, setBusy] = useState<"pin" | "passkey" | null>(null);
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isLocked = Boolean(status.lockedUntil && status.lockedUntil > new Date().toISOString());

  async function handleSetupPin(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    if (!/^\d{4}$/.test(pin)) {
      setErrorMsg("O PIN deve conter exatamente 4 dígitos numéricos.");
      return;
    }
    if (pin !== confirmPin) {
      setErrorMsg("A confirmação do PIN não coincide.");
      return;
    }
    setBusy("pin");
    try {
      const res = await fetch("/api/admin/security/pin/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin })
      });
      const body = (await res.json().catch(() => null)) as
        | (AdminSecurityStatus & { detail?: { message?: string } })
        | null;
      if (!res.ok) {
        setErrorMsg(body?.detail?.message ?? "Não foi possível configurar o PIN de 4 dígitos.");
        return;
      }
      if (body) setStatus(body);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleVerifyPin(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    if (!/^\d{4}$/.test(pin)) {
      setErrorMsg("Informe o PIN numérico de 4 dígitos.");
      return;
    }
    setBusy("pin");
    try {
      const res = await fetch("/api/admin/security/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin })
      });
      const body = (await res.json().catch(() => null)) as
        | (AdminSecurityStatus & { detail?: { message?: string } })
        | null;
      if (!res.ok) {
        setErrorMsg(body?.detail?.message ?? "PIN inválido.");
        setPin("");
        const statusRes = await fetch("/api/admin/security/status", { cache: "no-store" });
        if (statusRes.ok) {
          setStatus((await statusRes.json()) as AdminSecurityStatus);
        }
        return;
      }
      if (body) setStatus(body);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleAdminFaceCaptured(
    descriptor: number[]
  ): Promise<{ ok: boolean; error?: string }> {
    const res = await fetch("/api/admin/security/verify-face", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ descriptor })
    });
    const body = (await res.json().catch(() => null)) as
      | (AdminSecurityStatus & { detail?: { message?: string } })
      | null;
    if (!res.ok) {
      return {
        ok: false,
        error: body?.detail?.message ?? "Rosto não corresponde à conta administradora."
      };
    }
    if (body) setStatus(body);
    router.refresh();
    return { ok: true };
  }

  async function handlePasskeyUnlock() {
    setErrorMsg(null);
    if (typeof window === "undefined" || !("PublicKeyCredential" in window)) {
      setErrorMsg("Este navegador ou dispositivo não suporta Passkey / Reconhecimento Facial.");
      return;
    }
    setBusy("passkey");
    try {
      const authClient = createPlatformAuthClient();
      const passkeyRes = await authClient.signIn.passkey();
      if (passkeyRes?.error) {
        setErrorMsg(
          passkeyRes.error.message || "Falha ao verificar Reconhecimento Facial / Passkey."
        );
        return;
      }
      const res = await fetch("/api/admin/security/verify-passkey", { method: "POST" });
      const body = (await res.json().catch(() => null)) as
        | (AdminSecurityStatus & { detail?: { message?: string } })
        | null;
      if (!res.ok) {
        setErrorMsg(body?.detail?.message ?? "Não foi possível elevar a sessão admin.");
        return;
      }
      if (body) setStatus(body);
      router.refresh();
    } catch {
      setErrorMsg("Operação cancelada ou não suportada neste dispositivo.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6" data-testid="admin-stepup-gate">
      <Card className="border-[#FF6B00]/40 bg-[#1C1F23]">
        <CardHeader className="space-y-2">
          <Badge variant="accent" className="w-fit">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Área Admin · 2º Fator Obrigatório
          </Badge>
          <CardTitle className="text-xl text-[#F4F5F7]">
            {status.hasPin ? "Verificação Admin" : "Configurar PIN Admin (1º Acesso)"}
          </CardTitle>
          <CardDescription>
            {status.hasPin
              ? `Sessão de ${adminEmail} autenticada. Confirme seu Reconhecimento Facial (Passkey) ou PIN de 4 dígitos para liberar o console por 30 minutos.`
              : `Primeiro acesso de ${adminEmail}. Defina seu PIN numérico de 4 dígitos (armazenado com hash PBKDF2) para proteger a área administrativa.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLocked ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              PIN temporariamente bloqueado após 5 tentativas inválidas (até{" "}
              {new Date(status.lockedUntil!).toLocaleTimeString("pt-BR")}). Você ainda pode
              desbloquear usando Reconhecimento Facial (Passkey) se vinculado.
            </div>
          ) : null}

          {errorMsg ? (
            <p
              role="alert"
              data-testid="admin-stepup-error"
              className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
            >
              {errorMsg}
            </p>
          ) : null}

          {status.hasPin ? (
            <form onSubmit={handleVerifyPin} className="space-y-4">
              <Input
                label="PIN Admin (4 dígitos)"
                type="password"
                inputMode="numeric"
                maxLength={4}
                pattern="\d{4}"
                required
                autoComplete="one-time-code"
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                data-testid="admin-pin-verify-input"
              />
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                iconLeft={<KeyRound className="h-4 w-4" aria-hidden="true" />}
                loading={busy === "pin"}
                disabled={isLocked || busy === "passkey"}
                data-testid="admin-pin-verify-btn"
              >
                Desbloquear com PIN
              </Button>
            </form>
          ) : (
            <form onSubmit={handleSetupPin} className="space-y-4">
              <Input
                label="Definir PIN Admin (4 dígitos)"
                type="password"
                inputMode="numeric"
                maxLength={4}
                pattern="\d{4}"
                required
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                data-testid="admin-pin-setup-input"
              />
              <Input
                label="Confirmar PIN Admin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                pattern="\d{4}"
                required
                placeholder="••••"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                data-testid="admin-pin-confirm-input"
              />
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                iconLeft={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                loading={busy === "pin"}
                disabled={busy === "passkey"}
                data-testid="admin-pin-setup-btn"
              >
                Salvar PIN e liberar Console Admin
              </Button>
            </form>
          )}

          <div className="relative flex items-center py-1" aria-hidden="true">
            <div className="flex-1 border-t border-[#363B42]" />
            <span className="px-3 text-[11px] uppercase tracking-wider text-[#969DA6]">ou</span>
            <div className="flex-1 border-t border-[#363B42]" />
          </div>

          <Button
            type="button"
            variant="secondary"
            className="w-full"
            iconLeft={<ScanFace className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />}
            disabled={busy === "pin" || busy === "passkey"}
            onClick={() => {
              setErrorMsg(null);
              setFaceModalOpen(true);
            }}
            data-testid="admin-face-verify-btn"
          >
            Desbloquear com Reconhecimento Facial (Câmera)
          </Button>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            iconLeft={<KeyRound className="h-4 w-4 text-[#969DA6]" aria-hidden="true" />}
            loading={busy === "passkey"}
            disabled={busy === "pin"}
            onClick={() => void handlePasskeyUnlock()}
            data-testid="admin-passkey-verify-btn"
          >
            Passkey / Face ID do dispositivo
          </Button>

          {!status.hasPasskey ? (
            <p className="text-center text-[11px] text-[#969DA6]">
              Cadastre seu rosto pela câmera em Minha Conta (/app) para desbloquear o console sem
              digitar o PIN.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <FaceCameraModal
        open={faceModalOpen}
        mode="admin-verify"
        title="Verificação Facial Admin"
        description="Olhe para a câmera para confirmar sua identidade e desbloquear o Console Admin por 30 minutos."
        onClose={() => setFaceModalOpen(false)}
        onCaptured={handleAdminFaceCaptured}
      />
    </div>
  );
}
