"use client";

import { Car, FolderInput, Search } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { CatalogConfigurationSummary } from "@/components/catalog/catalog-explorer";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { ExteriorColorSelector } from "@/components/vehicles/exterior-color-selector";
import { InteriorColorSelector } from "@/components/vehicles/interior-color-selector";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface Step1BasicDataValues {
  configurationId: string;
  manufactureYear: string;
  modelYear: string;
  originMarketCode: "BR" | "PY" | "JP";
  saleCountryCode: "BR" | "PY";
  city: string;
  regionLabel: string;
  steeringPosition: "LHD" | "RHD";
  steeringConversionStatus: "original" | "converted_documented" | "converted_unverified";
  odometerValue: string;
  odometerUnit: "km" | "mi";
  exteriorColor: string;
  interiorColor: string;
  currencyCode: "BRL" | "PYG" | "USD";
  majorPrice: string;
  title: string;
}

interface Step1BasicDataProps {
  locale: SupportedLocale;
  values: Step1BasicDataValues;
  configurations: readonly CatalogConfigurationSummary[];
  garageVehicles: readonly PhysicalVehicleItem[];
  onChange: (patch: Partial<Step1BasicDataValues>) => void;
  onImportFromGarage: (vehicle: PhysicalVehicleItem) => Promise<void>;
  onSubmitContinue: (e: FormEvent) => void;
  submitting?: boolean;
  autosaveBadge?: React.ReactNode;
}

export function Step1BasicData({
  locale,
  values,
  configurations,
  garageVehicles,
  onChange,
  onImportFromGarage,
  onSubmitContinue,
  submitting = false,
  autosaveBadge
}: Step1BasicDataProps) {
  const isEs = locale === "es-PY";
  const [garageModalOpen, setGarageModalOpen] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [importingId, setImportingId] = useState<string | null>(null);

  const filteredConfigs = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return configurations;
    return configurations.filter((c) =>
      `${c.makeName} ${c.modelName} ${c.trimName} ${c.marketCode} ${c.modelYear}`
        .toLowerCase()
        .includes(q)
    );
  }, [catalogSearch, configurations]);

  function handleSelectConfig(cfgId: string) {
    const cfg = configurations.find((c) => c.id === cfgId);
    if (!cfg) {
      onChange({ configurationId: cfgId });
      return;
    }
    const suggestedTitle = `${cfg.makeName} ${cfg.modelName} ${cfg.trimName} ${cfg.modelYear}`;
    onChange({
      configurationId: cfgId,
      modelYear: String(cfg.modelYear),
      manufactureYear: values.manufactureYear || String(cfg.modelYear),
      originMarketCode:
        cfg.marketCode === "PY" || cfg.marketCode === "JP" ? cfg.marketCode : "BR",
      steeringPosition: cfg.steeringDefault === "RHD" ? "RHD" : "LHD",
      title:
        !values.title.trim() || values.title.startsWith("Anúncio ")
          ? suggestedTitle
          : values.title
    });
  }

  async function handlePickGarageVehicle(veh: PhysicalVehicleItem) {
    setImportingId(veh.id);
    try {
      await onImportFromGarage(veh);
      setGarageModalOpen(false);
    } finally {
      setImportingId(null);
    }
  }

  return (
    <Card data-testid="sell-step1-card">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Car className="h-5 w-5 text-[#FF8426]" aria-hidden="true" />
              {isEs ? "1. Datos básicos del vehículo" : "1. Dados básicos do veículo"}
            </CardTitle>
            <CardDescription className="mt-1">
              {isEs
                ? "Empieza rápido sin necesidad de VIN ni placa. Tu borrador se guarda automáticamente."
                : "Comece rápido sem precisar de VIN ou placa agora. Seu rascunho é salvo automaticamente."}
            </CardDescription>
          </div>
          {garageVehicles.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setGarageModalOpen(true)}
              data-testid="sell-import-garage-btn"
            >
              <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
              {isEs ? "Importar de mi Garaje" : "Importar da minha Garagem"}
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={onSubmitContinue} className="space-y-5">
          {/* Catálogo / Versão */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="md:col-span-1">
              <Input
                label={isEs ? "Buscar marca / modelo" : "Buscar marca / modelo"}
                placeholder={isEs ? "Ej.: Corolla, Haval..." : "Ex.: Corolla, Haval..."}
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                iconLeft={<Search className="h-4 w-4" aria-hidden="true" />}
              />
            </div>
            <div className="md:col-span-2">
              <Select
                label={isEs ? "Marca / Modelo / Versión" : "Marca / Modelo / Versão"}
                value={values.configurationId}
                onChange={(e) => handleSelectConfig(e.target.value)}
                data-testid="sell-config-select"
                options={[
                  {
                    value: "",
                    label: isEs
                      ? "Otro modelo / no listado en catálogo"
                      : "Outro modelo / não listado no catálogo"
                  },
                  ...filteredConfigs.map((c) => ({
                    value: c.id,
                    label: `${c.makeName} ${c.modelName} ${c.trimName} (${c.marketCode} · ${c.modelYear})`
                  }))
                ]}
              />
            </div>
          </div>

          {/* Anos, Km + Unidade */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Input
              label={isEs ? "Año fabricación" : "Ano fabricação"}
              type="number"
              required
              min={1950}
              max={2028}
              value={values.manufactureYear}
              onChange={(e) => onChange({ manufactureYear: e.target.value })}
              data-testid="sell-mfg-year-input"
            />
            <Input
              label={isEs ? "Año modelo" : "Ano modelo"}
              type="number"
              required
              min={1950}
              max={2029}
              value={values.modelYear}
              onChange={(e) => onChange({ modelYear: e.target.value })}
              data-testid="sell-model-year-input"
            />
            <Input
              label={isEs ? "Kilometraje" : "Quilometragem"}
              type="number"
              required
              min={0}
              max={2000000}
              step={1}
              placeholder="Ex.: 45000"
              value={values.odometerValue}
              onChange={(e) => onChange({ odometerValue: e.target.value })}
              data-testid="sell-odometer-input"
            />
            <Select
              label={isEs ? "Unidad" : "Unidade"}
              value={values.odometerUnit}
              onChange={(e) =>
                onChange({ odometerUnit: e.target.value === "mi" ? "mi" : "km" })
              }
              data-testid="sell-odometer-unit-select"
              options={[
                { value: "km", label: "km" },
                { value: "mi", label: "mi (milhas)" }
              ]}
            />
          </div>

          {/* Localização e Mercado */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Select
              label={isEs ? "País de venta" : "País de venda"}
              value={values.saleCountryCode}
              onChange={(e) => {
                const cc = e.target.value === "PY" ? "PY" : "BR";
                onChange({
                  saleCountryCode: cc,
                  currencyCode: cc === "PY" ? "PYG" : "BRL"
                });
              }}
              data-testid="sell-sale-country-select"
              options={[
                { value: "BR", label: "Brasil (BR)" },
                { value: "PY", label: "Paraguay (PY)" }
              ]}
            />
            <Select
              label={isEs ? "Mercado de origen" : "Mercado de origem"}
              value={values.originMarketCode}
              onChange={(e) =>
                onChange({
                  originMarketCode: e.target.value as "BR" | "PY" | "JP"
                })
              }
              options={[
                { value: "BR", label: "Brasil (BR)" },
                { value: "PY", label: "Paraguay (PY)" },
                { value: "JP", label: "Japan JDM (JP)" }
              ]}
            />
            <Input
              label={isEs ? "Ciudad" : "Cidade"}
              required
              placeholder={values.saleCountryCode === "PY" ? "Asunción" : "Curitiba"}
              value={values.city}
              onChange={(e) => onChange({ city: e.target.value })}
              data-testid="sell-city-input"
            />
            <Input
              label={isEs ? "Región / Barrio" : "Região / Bairro"}
              placeholder={isEs ? "Centro" : "Centro"}
              value={values.regionLabel}
              onChange={(e) => onChange({ regionLabel: e.target.value })}
              data-testid="sell-region-input"
            />
          </div>

          {/* Cores com amostras elegantes */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#363B42] bg-[#141619]/60 p-4 md:grid-cols-2">
            <ExteriorColorSelector
              label={isEs ? "Color exterior" : "Cor externa"}
              value={values.exteriorColor}
              onChange={(val) => onChange({ exteriorColor: val })}
              locale={locale}
              testId="sell-veh-color-select"
            />
            <InteriorColorSelector
              label={isEs ? "Color del interior" : "Cor interna"}
              value={values.interiorColor}
              onChange={(val) => onChange({ interiorColor: val })}
              locale={locale}
              testId="sell-veh-interior-color-select"
            />
          </div>

          {/* Preço, Moeda e Título sugerido */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="md:col-span-2">
              <Input
                label={isEs ? "Título del anuncio (editable)" : "Título do anúncio (editável)"}
                required
                placeholder="Ex.: Toyota Corolla Altis Hybrid 2023"
                value={values.title}
                onChange={(e) => onChange({ title: e.target.value })}
                data-testid="sell-draft-title-input"
              />
            </div>
            <Select
              label={isEs ? "Moneda" : "Moeda"}
              value={values.currencyCode}
              onChange={(e) =>
                onChange({ currencyCode: e.target.value as "BRL" | "PYG" | "USD" })
              }
              data-testid="sell-currency-select"
              options={[
                { value: "BRL", label: "BRL (R$)" },
                { value: "PYG", label: "PYG (₲)" },
                { value: "USD", label: "USD ($)" }
              ]}
            />
            <Input
              label={isEs ? "Precio pretendido" : "Preço pretendido"}
              type="text"
              inputMode="decimal"
              placeholder={values.currencyCode === "PYG" ? "115000000" : "148000"}
              value={values.majorPrice}
              onChange={(e) => onChange({ majorPrice: e.target.value })}
              data-testid="sell-price-input"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-4">
            <div className="text-xs text-[#A7ADB7]">{autosaveBadge}</div>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              data-testid="sell-step1-continue-btn"
            >
              {isEs ? "Continuar a fotos →" : "Continuar para fotos →"}
            </Button>
          </div>
        </form>
      </CardContent>

      <Dialog
        open={garageModalOpen}
        onClose={() => setGarageModalOpen(false)}
        title={isEs ? "Importar vehículo de mi Garaje" : "Importar veículo da minha Garagem"}
        description={
          isEs
            ? "Se creará un nuevo borrador usando los datos de tu vehículo registrado, sin alterar anuncios anteriores."
            : "Um novo rascunho será criado com os dados do veículo selecionado, sem alterar anúncios anteriores."
        }
      >
        <div className="max-h-72 space-y-2 overflow-y-auto py-2">
          {garageVehicles.map((veh) => (
            <div
              key={veh.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#363B42] bg-[#25292F] p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#F3F4F6]">
                  {veh.configurationSummary ?? "Veículo registrado"}
                </p>
                <p className="text-xs text-[#A7ADB7]">
                  {veh.manufactureYear}/{veh.modelYear} · {veh.maskedIdentifier}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={importingId === veh.id}
                onClick={() => void handlePickGarageVehicle(veh)}
                data-testid={`sell-garage-pick-${veh.id}`}
              >
                {isEs ? "Usar datos" : "Usar dados"}
              </Button>
            </div>
          ))}
        </div>
      </Dialog>
    </Card>
  );
}
