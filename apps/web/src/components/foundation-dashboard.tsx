"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import type { FoundationStatusSnapshot } from "@/lib/foundation-status";

interface FoundationDashboardProps {
  snapshot: FoundationStatusSnapshot;
}

function StatusPill({
  state,
  label
}: {
  state: "ok" | "degraded" | "offline" | "pending";
  label: string;
}) {
  const styles: Record<typeof state, string> = {
    ok: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    degraded: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    offline: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    pending: "border-[#FF6B00]/40 bg-[#FF6B00]/15 text-[#FF9140]"
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[state]}`}
    >
      {label}
    </span>
  );
}

export function FoundationDashboard({ snapshot }: FoundationDashboardProps) {
  const t = useTranslations("foundation");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  async function switchLocale(nextLocale: "pt-BR" | "es-PY") {
    await fetch("/api/locale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: nextLocale })
    });
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <div className="min-h-screen bg-[#121416] text-[#F4F5F7]">
      <header className="border-b border-[#363B42] bg-[#1C1F23]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FF6B00] font-bold text-[#121416]"
              aria-hidden="true"
            >
              AP
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FF9140]">
                {t("badge")}
              </p>
              <h1 className="text-base font-semibold text-[#F4F5F7] sm:text-lg">{t("title")}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2" role="group" aria-label={t("languageLabel")}>
            <span className="text-xs text-[#969DA6]">{t("languageLabel")}:</span>
            {(["pt-BR", "es-PY"] as const).map((code) => {
              const active = locale === code;
              return (
                <button
                  key={code}
                  type="button"
                  disabled={isPending}
                  onClick={() => switchLocale(code)}
                  aria-pressed={active}
                  data-testid={`foundation-locale-${code}`}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-[#FF6B00] text-[#121416]"
                      : "border border-[#363B42] bg-[#282C31] text-[#F4F5F7] hover:border-[#FF9140]"
                  }`}
                >
                  {code}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <section className="rounded-xl border border-[#363B42] bg-[#282C31] p-5">
          <p className="text-sm text-[#F4F5F7]">{t("subtitle")}</p>
          <p className="mt-2 text-xs text-[#969DA6]">{t("sandboxNotice")}</p>
        </section>

        <section
          aria-label="Foundation health status"
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          <article className="rounded-xl border border-[#363B42] bg-[#282C31] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F4F5F7]">{t("cards.webTitle")}</h2>
                <p className="mt-1 text-xs text-[#969DA6]">{t("cards.webDescription")}</p>
              </div>
              <StatusPill state={snapshot.web.status} label={t(`status.${snapshot.web.status}`)} />
            </div>
            <dl className="mt-4 space-y-1 text-xs text-[#969DA6]">
              <div className="flex justify-between">
                <dt>{t("labels.environment")}</dt>
                <dd className="font-mono text-[#F4F5F7]">{snapshot.environment}</dd>
              </div>
              <div className="flex justify-between">
                <dt>{t("labels.timestamp")}</dt>
                <dd className="font-mono text-[#F4F5F7]">{snapshot.timestampUtc}</dd>
              </div>
            </dl>
          </article>

          <article className="rounded-xl border border-[#363B42] bg-[#282C31] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F4F5F7]">{t("cards.apiTitle")}</h2>
                <p className="mt-1 text-xs text-[#969DA6]">{t("cards.apiDescription")}</p>
              </div>
              <StatusPill state={snapshot.api.status} label={t(`status.${snapshot.api.status}`)} />
            </div>
            <dl className="mt-4 space-y-1 text-xs text-[#969DA6]">
              <div className="flex justify-between">
                <dt>{t("labels.databaseMode")}</dt>
                <dd className="font-mono text-[#F4F5F7]">
                  {snapshot.api.databaseMode ?? "unreachable"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>{t("labels.paidAi")}</dt>
                <dd className="font-mono text-[#F4F5F7]">
                  {snapshot.api.aiPaidCallsEnabled ? t("labels.enabled") : t("labels.disabled")}
                </dd>
              </div>
            </dl>
          </article>

          <article className="rounded-xl border border-[#363B42] bg-[#282C31] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F4F5F7]">{t("cards.dbTitle")}</h2>
                <p className="mt-1 text-xs text-[#969DA6]">{t("cards.dbDescription")}</p>
              </div>
              <StatusPill
                state={snapshot.database.status}
                label={t(`status.${snapshot.database.status}`)}
              />
            </div>
            <dl className="mt-4 space-y-1 text-xs text-[#969DA6]">
              <div className="flex justify-between">
                <dt>{t("labels.mode")}</dt>
                <dd className="font-mono text-[#F4F5F7]">{snapshot.database.mode}</dd>
              </div>
              <div className="flex justify-between">
                <dt>PRAGMA foreign_keys</dt>
                <dd className="font-mono text-[#F4F5F7]">
                  {snapshot.database.foreignKeysEnabled ? "ON" : "OFF"}
                </dd>
              </div>
            </dl>
          </article>

          <article className="rounded-xl border border-[#363B42] bg-[#282C31] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F4F5F7]">{t("cards.authTitle")}</h2>
                <p className="mt-1 text-xs text-[#969DA6]">{t("cards.authDescription")}</p>
              </div>
              <StatusPill
                state={snapshot.auth.status}
                label={t(`status.${snapshot.auth.status}`)}
              />
            </div>
            <dl className="mt-4 space-y-1 text-xs text-[#969DA6]">
              <div className="flex justify-between">
                <dt>{t("labels.jwksKeys")}</dt>
                <dd className="font-mono text-[#F4F5F7]">{snapshot.auth.jwksKeyCount}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Endpoint</dt>
                <dd className="font-mono text-[#F4F5F7]">/api/auth/jwks</dd>
              </div>
            </dl>
          </article>
        </section>

        <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#F4F5F7]">{t("pendingServices.title")}</h2>
            <StatusPill state="pending" label={t("status.pending")} />
          </div>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs text-[#969DA6]">
            <li>{t("pendingServices.github")}</li>
            <li>{t("pendingServices.turso")}</li>
            <li>{t("pendingServices.vercel")}</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
