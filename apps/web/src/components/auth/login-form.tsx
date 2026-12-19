"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { KeyRound, ScanFace } from "lucide-react";
import { useState, type FormEvent } from "react";
import { createPlatformAuthClient } from "@automotive-platform/authentication/client";
import { FaceCameraModal } from "@/components/auth/face-camera-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export function LoginForm({ nextPath = "/app" }: { nextPath?: string }) {
  const tAuth = useTranslations("auth");
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [faceModalOpen, setFaceModalOpen] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password })
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setErrorMsg(body?.message || tAuth("genericError"));
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMsg(tAuth("genericError"));
    } finally {
      setLoading(false);
    }
  }

  async function handleFaceCaptured(
    descriptor: number[]
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch("/api/auth/face/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ descriptor })
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        return {
          ok: false,
          error:
            body?.message ||
            "Rosto não reconhecido. Tente novamente em boa iluminação ou entre com e-mail e senha."
        };
      }
      router.push(nextPath);
      router.refresh();
      return { ok: true };
    } catch {
      return { ok: false, error: "Erro ao validar reconhecimento facial." };
    }
  }

  async function handlePasskeySignIn() {
    setErrorMsg(null);
    if (typeof window === "undefined" || !("PublicKeyCredential" in window)) {
      setErrorMsg(tAuth("passkeyUnsupported"));
      return;
    }
    setPasskeyLoading(true);
    try {
      const authClient = createPlatformAuthClient();
      const result = await authClient.signIn.passkey();
      if (result?.error) {
        setErrorMsg(result.error.message || tAuth("passkeyError"));
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMsg(tAuth("passkeyError"));
    } finally {
      setPasskeyLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <Card>
        <CardHeader>
          <Badge variant="accent" className="w-fit">
            {tAuth("loginBadge")}
          </Badge>
          <CardTitle className="mt-2 text-xl">{tAuth("loginTitle")}</CardTitle>
          <CardDescription>{tAuth("loginSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label={tAuth("emailLabel")}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="login-email-input"
            />
            <Input
              label={tAuth("passwordLabel")}
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="login-password-input"
            />

            {errorMsg ? (
              <p
                role="alert"
                data-testid="login-error"
                className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-300"
              >
                {errorMsg}
              </p>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={loading}
              disabled={passkeyLoading}
              data-testid="login-submit-btn"
            >
              {tAuth("submitLogin")}
            </Button>

            <div className="relative flex items-center py-1" aria-hidden="true">
              <div className="flex-1 border-t border-[#363B42]" />
              <span className="px-3 text-[11px] uppercase tracking-wider text-[#969DA6]">
                {tAuth("orDivider")}
              </span>
              <div className="flex-1 border-t border-[#363B42]" />
            </div>

            <Button
              type="button"
              variant="secondary"
              className="w-full"
              iconLeft={<ScanFace className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />}
              disabled={loading || passkeyLoading}
              onClick={() => {
                setErrorMsg(null);
                setFaceModalOpen(true);
              }}
              data-testid="login-face-camera-btn"
            >
              Entrar com Reconhecimento Facial (Câmera)
            </Button>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              iconLeft={<KeyRound className="h-4 w-4 text-[#969DA6]" aria-hidden="true" />}
              loading={passkeyLoading}
              disabled={loading}
              onClick={() => void handlePasskeySignIn()}
              data-testid="login-passkey-btn"
            >
              Passkey / Face ID do dispositivo
            </Button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-[#969DA6]">
              <Link href="/auth/forgot-password" className="hover:text-[#FF9140]">
                {tAuth("forgotLink")}
              </Link>
              <Link
                href={
                  nextPath !== "/app"
                    ? `/auth/register?next=${encodeURIComponent(nextPath)}`
                    : "/auth/register"
                }
                className="text-[#FF9140] hover:underline"
              >
                {tAuth("noAccountLink")}
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      <FaceCameraModal
        open={faceModalOpen}
        mode="login"
        title="Entrar com Reconhecimento Facial"
        description="A câmera lê seu rosto localmente e identifica sua conta automaticamente — sem precisar digitar e-mail ou senha."
        onClose={() => setFaceModalOpen(false)}
        onCaptured={handleFaceCaptured}
      />
    </div>
  );
}
