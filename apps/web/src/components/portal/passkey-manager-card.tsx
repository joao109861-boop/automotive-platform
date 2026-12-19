"use client";

import { Camera, ChevronDown, ChevronUp, KeyRound, ScanFace, ShieldCheck, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPlatformAuthClient } from "@automotive-platform/authentication/client";
import { FaceCameraModal } from "@/components/auth/face-camera-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface PasskeyItem {
  id: string;
  name?: string | null;
  deviceType?: string | null;
  createdAt?: string | Date | null;
}

interface FaceEnrollmentStatus {
  enrolled: boolean;
  label: string | null;
  updatedAt: string | null;
}

export function PasskeyManagerCard() {
  const [faceStatus, setFaceStatus] = useState<FaceEnrollmentStatus>({
    enrolled: false,
    label: null,
    updatedAt: null
  });
  const [loadingFace, setLoadingFace] = useState(true);
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [removingFace, setRemovingFace] = useState(false);

  const [showPasskeys, setShowPasskeys] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [deviceName, setDeviceName] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFaceStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/face/enroll", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as FaceEnrollmentStatus;
        setFaceStatus(data);
      }
    } finally {
      setLoadingFace(false);
    }
  }, []);

  const loadPasskeys = useCallback(async () => {
    try {
      const authClient = createPlatformAuthClient();
      const res = await authClient.passkey.listUserPasskeys();
      if (res?.data && Array.isArray(res.data)) {
        setPasskeys(res.data as PasskeyItem[]);
      }
    } catch {
      // Silencioso caso o navegador não suporte WebAuthn
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/face/enroll", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<FaceEnrollmentStatus>) : null))
      .then((data) => {
        if (active && data) setFaceStatus(data);
      })
      .finally(() => {
        if (active) setLoadingFace(false);
      });

    const authClient = createPlatformAuthClient();
    authClient.passkey
      .listUserPasskeys()
      .then((res) => {
        if (active && res?.data && Array.isArray(res.data)) {
          setPasskeys(res.data as PasskeyItem[]);
        }
      })
      .catch(() => {
        // Silencioso caso o navegador não suporte WebAuthn
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleFaceCaptured(
    descriptor: number[]
  ): Promise<{ ok: boolean; error?: string }> {
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await fetch("/api/auth/face/enroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ descriptor, label: "Rosto principal" })
    });
    const body = (await res.json().catch(() => null)) as
      | (FaceEnrollmentStatus & { message?: string })
      | null;
    if (!res.ok) {
      return { ok: false, error: body?.message || "Erro ao cadastrar rosto." };
    }
    if (body) {
      setFaceStatus({
        enrolled: body.enrolled,
        label: body.label,
        updatedAt: body.updatedAt
      });
    } else {
      await loadFaceStatus();
    }
    setStatusMsg("Reconhecimento facial cadastrado! Agora você já pode entrar usando a câmera.");
    return { ok: true };
  }

  async function handleRemoveFace() {
    setErrorMsg(null);
    setStatusMsg(null);
    setRemovingFace(true);
    try {
      const res = await fetch("/api/auth/face/enroll", { method: "DELETE" });
      if (!res.ok) {
        setErrorMsg("Não foi possível remover o cadastro facial.");
        return;
      }
      setFaceStatus({ enrolled: false, label: null, updatedAt: null });
      setStatusMsg("Dados faciais removidos da sua conta.");
    } finally {
      setRemovingFace(false);
    }
  }

  async function handleAddPasskey() {
    setErrorMsg(null);
    setStatusMsg(null);
    if (typeof window === "undefined" || !("PublicKeyCredential" in window)) {
      setErrorMsg("Este navegador ou dispositivo não suporta Passkey / biometria nativa.");
      return;
    }
    setAdding(true);
    try {
      const authClient = createPlatformAuthClient();
      const res = await authClient.passkey.addPasskey({
        name: deviceName.trim() || "Biometria do dispositivo",
        authenticatorAttachment: "platform"
      });
      if (res?.error) {
        setErrorMsg(
          res.error.message || "Não foi possível vincular a Passkey / Face ID do dispositivo."
        );
        return;
      }
      setDeviceName("");
      setStatusMsg("Passkey vinculada com sucesso à sua conta.");
      await loadPasskeys();
    } catch {
      setErrorMsg("Operação cancelada ou não suportada neste dispositivo.");
    } finally {
      setAdding(false);
    }
  }

  async function handleDeletePasskey(id: string) {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyId(id);
    try {
      const authClient = createPlatformAuthClient();
      const res = await authClient.passkey.deletePasskey({ id });
      if (res?.error) {
        setErrorMsg(res.error.message || "Não foi possível remover a credencial.");
        return;
      }
      setStatusMsg("Passkey removida da sua conta.");
      await loadPasskeys();
    } catch {
      setErrorMsg("Erro ao remover Passkey.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="border-[#FF6B00]/40" data-testid="account-passkey-card">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ScanFace className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Segurança &amp; Reconhecimento Facial
            </CardTitle>
            <CardDescription>
              Cadastre seu rosto pela câmera para entrar sem e-mail e sem senha. Apenas o vetor
              matemático (128 números) é salvo — nenhuma foto é enviada ou armazenada (LGPD).
            </CardDescription>
          </div>
          {loadingFace ? (
            <Badge variant="default">Verificando...</Badge>
          ) : faceStatus.enrolled ? (
            <Badge variant="ok">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Rosto cadastrado
            </Badge>
          ) : (
            <Badge variant="warning">Rosto não cadastrado</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4">
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-[#F4F5F7]">
              Reconhecimento Facial pela Câmera (Webcam / Frontal)
            </p>
            <p className="text-[#969DA6]">
              {faceStatus.enrolled
                ? `Ativo (${faceStatus.label || "Rosto principal"})${
                    faceStatus.updatedAt
                      ? ` · atualizado em ${new Date(faceStatus.updatedAt).toLocaleDateString("pt-BR")}`
                      : ""
                  }.`
                : "Ative agora para fazer login com o rosto em qualquer PC ou celular com câmera."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              iconLeft={<Camera className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setErrorMsg(null);
                setFaceModalOpen(true);
              }}
              data-testid="account-face-enroll-btn"
            >
              {faceStatus.enrolled ? "Atualizar rosto" : "Cadastrar rosto pela câmera"}
            </Button>
            {faceStatus.enrolled ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={removingFace}
                iconLeft={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => void handleRemoveFace()}
                data-testid="account-face-delete-btn"
              >
                Remover
              </Button>
            ) : null}
          </div>
        </div>

        {statusMsg ? (
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
            {statusMsg}
          </p>
        ) : null}
        {errorMsg ? (
          <p
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-300"
          >
            {errorMsg}
          </p>
        ) : null}

        {/* Opção secundária: Passkey / Face ID nativo do dispositivo */}
        <div className="rounded-lg border border-[#363B42] bg-[#1C1F23]/60">
          <button
            type="button"
            onClick={() => setShowPasskeys((prev) => !prev)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs text-[#D1D5DB] hover:text-[#F4F5F7]"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <KeyRound className="h-3.5 w-3.5 text-[#969DA6]" aria-hidden="true" />
              Passkey / Face ID do dispositivo (WebAuthn opcional) · {passkeys.length} ativa(s)
            </span>
            {showPasskeys ? (
              <ChevronUp className="h-4 w-4 text-[#969DA6]" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#969DA6]" aria-hidden="true" />
            )}
          </button>

          {showPasskeys ? (
            <div className="space-y-3 border-t border-[#363B42] p-3.5">
              <p className="text-[11px] text-[#969DA6]">
                Requer biometria nativa do sistema operacional (Face ID no iPhone, Touch ID no Mac
                ou Windows Hello facial/digital no PC).
              </p>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Input
                    label="Nome do dispositivo (opcional)"
                    placeholder="Ex.: iPhone / Notebook Trabalho"
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    data-testid="account-passkey-name-input"
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  iconLeft={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                  loading={adding}
                  onClick={() => void handleAddPasskey()}
                  data-testid="account-passkey-add-btn"
                >
                  Ativar neste dispositivo
                </Button>
              </div>

              {loadingList ? (
                <p className="text-xs text-[#969DA6]">Carregando Passkeys...</p>
              ) : passkeys.length === 0 ? (
                <p className="text-xs text-[#969DA6]">Nenhuma Passkey vinculada ainda.</p>
              ) : (
                <div className="space-y-2">
                  {passkeys.map((pk) => (
                    <div
                      key={pk.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#121416] px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#F4F5F7]">
                          {pk.name || "Passkey do dispositivo"}
                        </p>
                        <p className="text-[11px] text-[#969DA6]">
                          Tipo: {pk.deviceType || "platform"}
                          {pk.createdAt
                            ? ` · Cadastrada em ${new Date(pk.createdAt).toLocaleDateString("pt-BR")}`
                            : ""}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        iconLeft={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        loading={busyId === pk.id}
                        onClick={() => void handleDeletePasskey(pk.id)}
                        data-testid={`account-passkey-delete-${pk.id}`}
                      >
                        Remover
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </CardContent>

      <FaceCameraModal
        open={faceModalOpen}
        mode="enroll"
        title={faceStatus.enrolled ? "Atualizar rosto cadastrado" : "Cadastrar rosto pela câmera"}
        onClose={() => setFaceModalOpen(false)}
        onCaptured={handleFaceCaptured}
      />
    </Card>
  );
}
