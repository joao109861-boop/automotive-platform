"use client";

import { ScanFace, ShieldCheck, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPlatformAuthClient } from "@automotive-platform/authentication/client";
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

export function PasskeyManagerCard() {
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [deviceName, setDeviceName] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPasskeys = useCallback(async () => {
    try {
      const authClient = createPlatformAuthClient();
      const res = await authClient.passkey.listUserPasskeys();
      if (res?.data && Array.isArray(res.data)) {
        setPasskeys(res.data as PasskeyItem[]);
      }
    } catch {
      // Silencioso no carregamento inicial caso o navegador não suporte WebAuthn
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const authClient = createPlatformAuthClient();
    authClient.passkey
      .listUserPasskeys()
      .then((res) => {
        if (active && res?.data && Array.isArray(res.data)) {
          setPasskeys(res.data as PasskeyItem[]);
        }
      })
      .catch(() => {
        // Silencioso no carregamento inicial caso o navegador não suporte WebAuthn
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
          res.error.message || "Não foi possível vincular o Reconhecimento Facial / Passkey."
        );
        return;
      }
      setDeviceName("");
      setStatusMsg("Reconhecimento Facial / Passkey vinculado com sucesso à sua conta.");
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
    <Card data-testid="account-passkey-card">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ScanFace className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Reconhecimento Facial / Passkey (WebAuthn)
            </CardTitle>
            <CardDescription>
              Entre sem digitar senha usando Face ID, Windows Hello ou biometria nativa do Android.
              Sua biometria permanece no dispositivo — apenas a chave pública é vinculada à conta
              (LGPD).
            </CardDescription>
          </div>
          <Badge variant="ok">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            {passkeys.length} ativa(s)
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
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
            variant="primary"
            iconLeft={<ScanFace className="h-4 w-4" aria-hidden="true" />}
            loading={adding}
            onClick={() => void handleAddPasskey()}
            data-testid="account-passkey-add-btn"
          >
            Ativar neste dispositivo
          </Button>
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

        {loadingList ? (
          <p className="text-xs text-[#969DA6]">Carregando credenciais biométricas...</p>
        ) : passkeys.length === 0 ? (
          <p className="text-xs text-[#969DA6]">
            Nenhuma Passkey / biometria vinculada ainda.
          </p>
        ) : (
          <div className="space-y-2">
            {passkeys.map((pk) => (
              <div
                key={pk.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2.5 text-xs"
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
      </CardContent>
    </Card>
  );
}
