"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export function ForgotPasswordForm() {
  const tAuth = useTranslations("auth");

  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setSent(false);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/request-password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          redirectTo: "/auth/login"
        })
      });
      if (!res.ok) {
        setErrorMsg(tAuth("genericError"));
        return;
      }
      setSent(true);
    } catch {
      setErrorMsg(tAuth("genericError"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <Card>
        <CardHeader>
          <Badge variant="warning" className="w-fit">
            {tAuth("forgotBadge")}
          </Badge>
          <CardTitle className="mt-2 text-xl">{tAuth("forgotTitle")}</CardTitle>
          <CardDescription>{tAuth("forgotSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label={tAuth("emailLabel")}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="forgot-email-input"
            />

            {sent ? (
              <p
                role="status"
                data-testid="forgot-success"
                className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-300"
              >
                {tAuth("sandboxResetSent")}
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
              type="submit"
              variant="primary"
              className="w-full"
              loading={loading}
              data-testid="forgot-submit-btn"
            >
              {tAuth("submitForgot")}
            </Button>

            <div className="pt-2 text-center text-xs text-[#969DA6]">
              <Link href="/auth/login" className="text-[#FF9140] hover:underline">
                {tAuth("hasAccountLink")}
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
