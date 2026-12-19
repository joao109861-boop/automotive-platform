"use client";

import { Camera, Loader2, ScanFace, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ensureFaceModelsLoaded,
  extractFaceDescriptorFromVideo
} from "@/lib/face-recognition";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export function FaceCameraModal({
  open,
  mode,
  title,
  description,
  onClose,
  onCaptured
}: {
  open: boolean;
  mode: "enroll" | "login" | "admin-verify";
  title: string;
  description?: string;
  onClose: () => void;
  onCaptured: (descriptor: number[]) => Promise<{ ok: boolean; error?: string }>;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [modelsReady, setModelsReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>("Preparando câmera...");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopCameraTracks = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    stopCameraTracks();
    setCameraReady(false);
  }, [stopCameraTracks]);

  useEffect(() => {
    if (!open) {
      stopCameraTracks();
      return;
    }

    let cancelled = false;

    const initTimer = window.setTimeout(() => {
      if (cancelled) return;
      setErrorMsg(null);
      setCameraReady(false);
      setModelsReady(false);
      setStatusMsg("Iniciando câmera e carregando modelo facial local...");

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setErrorMsg(
          "Câmera não disponível neste navegador ou conexão insegura (use HTTPS ou localhost)."
        );
        return;
      }

      const modelTask = ensureFaceModelsLoaded()
        .then(() => {
          if (!cancelled) setModelsReady(true);
        })
        .catch(() => {
          if (!cancelled) {
            setErrorMsg("Não foi possível carregar o modelo facial local.");
          }
        });

      const cameraTask = navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 }
          },
          audio: false
        })
        .then((stream) => {
          if (cancelled) {
            for (const track of stream.getTracks()) track.stop();
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            void videoRef.current.play().catch(() => undefined);
          }
          setCameraReady(true);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const name = err instanceof Error ? err.name : "";
          if (name === "NotAllowedError" || name === "PermissionDeniedError") {
            setErrorMsg(
              "Permissão da câmera negada. Libere o acesso à câmera no navegador e tente novamente."
            );
          } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
            setErrorMsg("Nenhuma câmera/webcam foi encontrada neste dispositivo.");
          } else {
            setErrorMsg("Não foi possível ativar a câmera. Verifique se outro app a está usando.");
          }
        });

      void Promise.all([modelTask, cameraTask]).then(() => {
        if (!cancelled) {
          setStatusMsg("Posicione seu rosto no centro do círculo e clique em Capturar.");
        }
      });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      stopCameraTracks();
    };
  }, [open, stopCameraTracks]);

  async function handleCapture() {
    const video = videoRef.current;
    if (!video || !cameraReady || !modelsReady) return;
    setErrorMsg(null);
    setCapturing(true);
    setStatusMsg("Analisando rosto...");
    try {
      let result = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        result = await extractFaceDescriptorFromVideo(video);
        if (result) break;
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }

      if (!result) {
        setErrorMsg(
          "Nenhum rosto nítido detectado. Olhe de frente para a câmera em local iluminado e tente novamente."
        );
        setStatusMsg("Posicione seu rosto no centro do círculo e clique em Capturar.");
        return;
      }

      setStatusMsg(
        mode === "enroll"
          ? "Salvando assinatura facial matemática..."
          : "Verificando identidade facial..."
      );
      const response = await onCaptured(result.descriptor);
      if (!response.ok) {
        setErrorMsg(
          response.error ??
            (mode === "enroll"
              ? "Não foi possível salvar o reconhecimento facial."
              : "Rosto não reconhecido.")
        );
        setStatusMsg("Posicione seu rosto no centro do círculo e tente novamente.");
        return;
      }
      stopCamera();
      onClose();
    } catch {
      setErrorMsg("Falha ao processar leitura facial. Tente novamente.");
      setStatusMsg("Posicione seu rosto no centro do círculo e clique em Capturar.");
    } finally {
      setCapturing(false);
    }
  }

  const actionLabel =
    mode === "enroll"
      ? "Capturar e cadastrar rosto"
      : mode === "admin-verify"
        ? "Verificar e desbloquear"
        : "Capturar e entrar";

  return (
    <Dialog
      open={open}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title={title}
      description={
        description ??
        "Processamento 100% local no navegador. Nenhuma foto é enviada ou armazenada — apenas o vetor matemático (LGPD)."
      }
      closeLabel="Fechar"
    >
      <div className="space-y-4" data-testid="face-camera-modal">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#363B42] bg-[#121416]">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full -scale-x-100 object-cover"
          />

          {/* Oval alignment guide */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-[72%] w-[48%] rounded-[999px] border-2 border-dashed border-[#FF6B00]/80 shadow-[0_0_0_9999px_rgba(18,20,22,0.45)]" />
          </div>

          {!cameraReady || !modelsReady ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#121416]/75 px-4 text-center text-xs text-[#D1D5DB]">
              <Loader2 className="h-6 w-6 animate-spin text-[#FF9140]" aria-hidden="true" />
              <span>{statusMsg}</span>
            </div>
          ) : null}
        </div>

        <p className="flex items-center gap-2 text-xs text-[#969DA6]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>{errorMsg ? "Verifique o aviso abaixo:" : statusMsg}</span>
        </p>

        {errorMsg ? (
          <p
            role="alert"
            data-testid="face-camera-error"
            className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={capturing}
            disabled={!cameraReady || !modelsReady || capturing}
            onClick={() => void handleCapture()}
            data-testid="face-camera-capture-btn"
            iconLeft={
              mode === "enroll" ? (
                <Camera className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ScanFace className="h-4 w-4" aria-hidden="true" />
              )
            }
          >
            {actionLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
