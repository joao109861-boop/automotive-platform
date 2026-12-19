"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, ScanFace } from "lucide-react";
import { useState, type FormEvent } from "react";
import { createPlatformAuthClient } from "@automotive-platform/authentication/client";
import { FaceCameraModal } from "@/components/auth/face-camera-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export function RegisterForm({ nextPath = "/app" }: { nextPath?: string }) {
  const tAuth = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phoneE164, setPhoneE164] = useState("");
  const [city, setCity] = useState("");
  const [countryCode, setCountryCode] = useState<"BR" | "PY">("BR");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPasskeyStep, setShowPasskeyStep] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeySuccess, setPasskeySuccess] = useState(false);
  const [faceModalOpen, setFaceModalOpen] = useState(false);

  async function createAccount(): Promise<boolean> {
    const signUpRes = await fetch("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        email: email.trim(),
        password
      })
    });
    if (!signUpRes.ok) {
      const body = (await signUpRes.json().catch(() => null)) as { message?: string } | null;
      setErrorMsg(body?.message || tAuth("genericError"));
      return false;
    }

    // Provisiona perfil comprador inicial e registra consentimentos via BFF
    await fetch("/api/identity/me", { method: "GET" });
    await fetch("/api/identity/profiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileType: "buyer",
        displayName: name.trim(),
        countryCode,
        preferredLocale: locale === "es-PY" ? "es-PY" : "pt-BR"
      })
    });
    await fetch("/api/identity/consents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        consentType: "terms_of_use",
        granted: true,
        countryCode
      })
    });
    await fetch("/api/verifications/contact", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phoneE164: phoneE164.trim() || null,
        city: city.trim() || null,
        countryCode
      })
    });
    return true;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    if (!acceptTerms) {
      setErrorMsg(tAuth("genericError"));
      return;
    }

    setLoading(true);
    try {
      const created = await createAccount();
      if (!created) return;

      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMsg(tAuth("genericError"));
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterWithFaceCamera() {
    setErrorMsg(null);
    if (name.trim().length < 2 || !email.trim() || password.length < 8 || !acceptTerms) {
      setErrorMsg(tAuth("passkeyFillFormFirst"));
      return;
    }

    setPasskeyLoading(true);
    try {
      const created = await createAccount();
      if (!created) return;
      setFaceModalOpen(true);
    } finally {
      setPasskeyLoading(false);
    }
  }

  async function handleFaceEnrollCaptured(
    descriptor: number[]
  ): Promise<{ ok: boolean; error?: string }> {
    const res = await fetch("/api/auth/face/enroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        descriptor,
        label: name.trim() ? `Rosto de ${name.trim()}` : "Rosto principal"
      })
    });
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    if (!res.ok) {
      return { ok: false, error: body?.message || "Erro ao cadastrar rosto." };
    }
    router.push(nextPath);
    router.refresh();
    return { ok: true };
  }

  async function handleRegisterWithPasskey() {
    setErrorMsg(null);
    if (name.trim().length < 2 || !email.trim() || password.length < 8 || !acceptTerms) {
      setErrorMsg(tAuth("passkeyFillFormFirst"));
      return;
    }
    if (typeof window === "undefined" || !("PublicKeyCredential" in window)) {
      setErrorMsg(tAuth("passkeyUnsupported"));
      return;
    }

    setPasskeyLoading(true);
    try {
      const created = await createAccount();
      if (!created) return;

      const authClient = createPlatformAuthClient();
      const result = await authClient.passkey.addPasskey({
        name: name.trim() ? `Biometria de ${name.trim()}` : "Dispositivo principal",
        authenticatorAttachment: "platform"
      });
      if (result?.error) {
        setErrorMsg(result.error.message || tAuth("passkeyError"));
        setShowPasskeyStep(true);
        return;
      }

      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMsg(tAuth("passkeyError"));
      setShowPasskeyStep(true);
    } finally {
      setPasskeyLoading(false);
    }
  }

  async function handleEnrollPasskey() {
    setErrorMsg(null);
    setPasskeyLoading(true);
    try {
      const authClient = createPlatformAuthClient();
      const result = await authClient.passkey.addPasskey({
        name: name.trim() ? `Biometria de ${name.trim()}` : "Dispositivo principal",
        authenticatorAttachment: "platform"
      });
      if (result?.error) {
        setErrorMsg(result.error.message || tAuth("passkeyError"));
        return;
      }
      setPasskeySuccess(true);
      setTimeout(() => {
        router.push(nextPath);
        router.refresh();
      }, 600);
    } catch {
      setErrorMsg(tAuth("passkeyError"));
    } finally {
      setPasskeyLoading(false);
    }
  }

  if (showPasskeyStep) {
    return (
      <div className="mx-auto max-w-md px-4 py-10 sm:px-6" data-testid="register-passkey-step">
        <Card>
          <CardHeader>
            <Badge variant="accent" className="w-fit">
              <ScanFace className="h-3.5 w-3.5" aria-hidden="true" />
              WebAuthn / Passkey
            </Badge>
            <CardTitle className="mt-2 text-xl">{tAuth("passkeyRegisterTitle")}</CardTitle>
            <CardDescription>{tAuth("passkeyRegisterSubtitle")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {passkeySuccess ? (
              <p className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {tAuth("passkeySuccess")}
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

            <Button
              type="button"
              variant="primary"
              className="w-full"
              iconLeft={<ScanFace className="h-4 w-4" aria-hidden="true" />}
              loading={passkeyLoading}
              disabled={passkeySuccess}
              onClick={() => void handleEnrollPasskey()}
              data-testid="register-passkey-btn"
            >
              {tAuth("passkeyRegisterBtn")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={passkeyLoading}
              onClick={() => {
                router.push(nextPath);
                router.refresh();
              }}
              data-testid="register-passkey-skip-btn"
            >
              {tAuth("passkeySkipBtn")}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:px-6">
      <Card>
        <CardHeader>
          <Badge variant="accent" className="w-fit">
            {tAuth("registerBadge")}
          </Badge>
          <CardTitle className="mt-2 text-xl">{tAuth("registerTitle")}</CardTitle>
          <CardDescription>{tAuth("registerSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label={tAuth("nameLabel")}
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="register-name-input"
            />
            <Input
              label={tAuth("emailLabel")}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="register-email-input"
            />
            <Input
              label={tAuth("passwordLabel")}
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="register-password-input"
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label={tAuth("phoneLabel")}
                type="tel"
                placeholder="+5541999990000"
                value={phoneE164}
                onChange={(e) => setPhoneE164(e.target.value)}
                data-testid="register-phone-input"
              />
              <Input
                label={tAuth("cityLabel")}
                type="text"
                placeholder="Curitiba"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                data-testid="register-city-input"
              />
            </div>
            <Select
              label={tAuth("countryLabel")}
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value as "BR" | "PY")}
              options={[
                { value: "BR", label: "Brasil (BR)" },
                { value: "PY", label: "Paraguay (PY)" }
              ]}
              data-testid="register-country-select"
            />
            <Checkbox
              label={tAuth("termsLabel")}
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              data-testid="register-terms-checkbox"
            />

            {errorMsg ? (
              <p
                role="alert"
                data-testid="register-error"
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
              data-testid="register-submit-btn"
            >
              {tAuth("submitRegister")}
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
              loading={passkeyLoading}
              disabled={loading}
              onClick={() => void handleRegisterWithFaceCamera()}
              data-testid="register-with-passkey-btn"
            >
              Cadastrar com Reconhecimento Facial (opcional)
            </Button>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={loading || passkeyLoading}
              onClick={() => void handleRegisterWithPasskey()}
              data-testid="register-with-webauthn-btn"
            >
              Ou vincular Passkey / Face ID do dispositivo
            </Button>

            <div className="pt-2 text-center text-xs text-[#969DA6]">
              <Link
                href={
                  nextPath !== "/app"
                    ? `/auth/login?next=${encodeURIComponent(nextPath)}`
                    : "/auth/login"
                }
                className="text-[#FF9140] hover:underline"
              >
                {tAuth("hasAccountLink")}
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      <FaceCameraModal
        open={faceModalOpen}
        mode="enroll"
        title="Cadastrar Reconhecimento Facial"
        description="Sua conta foi criada! Agora posicione seu rosto para ativar o login rápido pela câmera (opcional)."
        onClose={() => {
          setFaceModalOpen(false);
          router.push(nextPath);
          router.refresh();
        }}
        onCaptured={handleFaceEnrollCaptured}
      />
    </div>
  );
}
