"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    if (!acceptTerms) {
      setErrorMsg(tAuth("genericError"));
      return;
    }

    setLoading(true);
    try {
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
        return;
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

      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMsg(tAuth("genericError"));
    } finally {
      setLoading(false);
    }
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
              data-testid="register-submit-btn"
            >
              {tAuth("submitRegister")}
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
    </div>
  );
}
