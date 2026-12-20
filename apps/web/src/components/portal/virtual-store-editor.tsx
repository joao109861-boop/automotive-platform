"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { Store, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export interface VirtualStoreProfileData {
  userId: string;
  displayName: string;
  regionLabel: string | null;
  slug?: string | null;
  tradeDescription?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  facadeUrl?: string | null;
  commercialWhatsapp?: string | null;
  commercialPhone?: string | null;
  commercialEmail?: string | null;
}

function resolveProMediaUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("/api/v1/public/profiles/")) {
    return raw.replace("/api/v1/public/profiles/", "/api/public/profiles/");
  }
  return raw;
}

export function VirtualStoreEditor({ profile }: { profile: VirtualStoreProfileData }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [slug, setSlug] = useState(profile.slug ?? "");
  const [regionLabel, setRegionLabel] = useState(profile.regionLabel ?? "");
  const [tradeDescription, setTradeDescription] = useState(profile.tradeDescription ?? "");
  const [commercialWhatsapp, setCommercialWhatsapp] = useState(profile.commercialWhatsapp ?? "");
  const [commercialPhone, setCommercialPhone] = useState(profile.commercialPhone ?? "");
  const [commercialEmail, setCommercialEmail] = useState(profile.commercialEmail ?? "");

  const [logoUrl, setLogoUrl] = useState<string | null>(profile.logoUrl ?? null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(profile.bannerUrl ?? null);
  const [facadeUrl, setFacadeUrl] = useState<string | null>(profile.facadeUrl ?? null);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "banner" | "facade" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleUpload(
    kind: "logo" | "banner" | "facade",
    event: ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(kind);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(
        `/api/identity/profiles/independent-pro/media/${kind}`,
        { method: "POST", body: formData }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.detail?.message ?? `Falha ao enviar ${kind}.`);
        return;
      }
      const nextUrl = String(data?.url ?? "");
      if (kind === "logo") setLogoUrl(nextUrl);
      if (kind === "banner") setBannerUrl(nextUrl);
      if (kind === "facade") setFacadeUrl(nextUrl);
      setFeedback(
        kind === "logo"
          ? "Logotipo atualizado."
          : kind === "banner"
            ? "Banner atualizado."
            : "Foto de fachada/ponto de atendimento atualizada (não concede selo físico automaticamente)."
      );
      router.refresh();
    } finally {
      setUploading(null);
      event.target.value = "";
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/identity/profiles/independent-pro", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          slug: slug.trim() || null,
          regionLabel: regionLabel.trim() || null,
          tradeDescription: tradeDescription.trim() || null,
          commercialWhatsapp: commercialWhatsapp.trim() || null,
          commercialPhone: commercialPhone.trim() || null,
          commercialEmail: commercialEmail.trim() || null
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.detail?.message ?? "Não foi possível salvar a Loja Virtual.");
        return;
      }
      if (data?.slug) setSlug(String(data.slug));
      setFeedback("Dados da Loja Virtual salvos com sucesso.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const publicPath = `/loja-virtual/${encodeURIComponent(slug.trim() || profile.userId)}`;

  return (
    <Card data-testid="virtual-store-editor-card">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Store className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Minha Loja Virtual (Vendedor Independente PRO)
            </CardTitle>
            <CardDescription>
              Personalize sua vitrine pública com logotipo, banner, foto de fachada opcional e contatos protegidos.
            </CardDescription>
          </div>
          <Link
            href={publicPath}
            className="inline-flex h-8 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
          >
            Abrir Loja Virtual
          </Link>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {(
            [
              ["logo", "Logotipo", logoUrl, "h-20 w-20"],
              ["banner", "Banner", bannerUrl, "h-20 w-full"],
              ["facade", "Fachada (opcional)", facadeUrl, "h-20 w-full"]
            ] as const
          ).map(([kind, label, rawUrl, sizeClass]) => {
            const preview = resolveProMediaUrl(rawUrl);
            return (
              <div
                key={kind}
                className="space-y-2 rounded-lg border border-[#363B42] bg-[#121416] p-3"
              >
                <p className="font-semibold text-[#F4F5F7]">{label}</p>
                {preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={preview}
                    alt={label}
                    className={`${sizeClass} rounded-lg border border-[#363B42] object-cover`}
                  />
                ) : (
                  <p className="text-[#969DA6]">Nenhuma imagem enviada.</p>
                )}
                {kind === "facade" ? (
                  <p className="text-[11px] text-[#969DA6]">
                    Foto informativa. Não concede selo Loja Física Verificada.
                  </p>
                ) : null}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-1.5 font-semibold text-[#F4F5F7] hover:border-[#FF9140]">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {uploading === kind ? "Enviando..." : `Carregar ${label.toLowerCase()}`}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={uploading !== null}
                    data-testid={`virtual-store-upload-${kind}`}
                    onChange={(e) => void handleUpload(kind, e)}
                  />
                </label>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Nome público / comercial"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            <Input
              label="Endereço exclusivo (slug)"
              placeholder="meu-nome-autos"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
            />
            <Input
              label="Região de atuação"
              placeholder="Curitiba e região - PR"
              value={regionLabel}
              onChange={(e) => setRegionLabel(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="WhatsApp comercial"
              value={commercialWhatsapp}
              onChange={(e) => setCommercialWhatsapp(e.target.value)}
            />
            <Input
              label="Telefone comercial"
              value={commercialPhone}
              onChange={(e) => setCommercialPhone(e.target.value)}
            />
            <Input
              label="E-mail comercial"
              type="email"
              value={commercialEmail}
              onChange={(e) => setCommercialEmail(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#D1D5DB]">Descrição da Loja Virtual</label>
            <textarea
              rows={3}
              value={tradeDescription}
              onChange={(e) => setTradeDescription(e.target.value)}
              className="w-full rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs text-[#F4F5F7] focus:border-[#FF6B00] focus:outline-none"
            />
          </div>

          {feedback ? <p className="text-emerald-400">{feedback}</p> : null}
          {errorMsg ? <p className="text-rose-400">{errorMsg}</p> : null}

          <Button type="submit" size="sm" variant="primary" loading={saving}>
            Salvar Loja Virtual
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
