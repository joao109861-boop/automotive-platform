"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Compass, MapPin, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const BranchMapCanvas = dynamic(() => import("./branch-map-canvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-72 w-full items-center justify-center rounded-lg border border-[#363B42] bg-[#121416] text-xs text-[#969DA6]">
      Carregando mapa Leaflet...
    </div>
  )
});

export interface BranchLocationValue {
  branchId: string;
  latitude: number;
  longitude: number;
  formattedAddress: string;
  city: string;
  stateRegion: string | null;
  postalCode: string | null;
  countryCode: string;
  geocodeSource: "geoapify" | "manual_pin" | "sandbox_geocode";
  pinConfirmed: boolean;
  pinConfirmedAt: string | null;
  updatedAt: string;
}

interface GeocodeCandidate {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  city: string;
  stateRegion: string | null;
  postalCode: string | null;
  countryCode: "BR" | "PY";
  source: "geoapify" | "manual_pin" | "sandbox_geocode";
}

export function BranchLocationPicker({
  orgId,
  branchId,
  branchName,
  initialCity,
  initialCountryCode,
  initialLocation,
  onSaved
}: {
  orgId: string;
  branchId: string;
  branchName: string;
  initialCity: string;
  initialCountryCode: string;
  initialLocation: BranchLocationValue | null;
  onSaved: (loc: BranchLocationValue) => void;
}) {
  const defaultLat =
    initialLocation?.latitude ?? (initialCountryCode === "PY" ? -25.28646 : -23.561414);
  const defaultLng =
    initialLocation?.longitude ?? (initialCountryCode === "PY" ? -57.647 : -46.655881);

  const [query, setQuery] = useState(initialLocation?.city ?? initialCity);
  const [latitude, setLatitude] = useState(String(defaultLat));
  const [longitude, setLongitude] = useState(String(defaultLng));
  const [formattedAddress, setFormattedAddress] = useState(
    initialLocation?.formattedAddress ?? `${initialCity}, ${initialCountryCode}`
  );
  const [city, setCity] = useState(initialLocation?.city ?? initialCity);
  const [stateRegion, setStateRegion] = useState(initialLocation?.stateRegion ?? "");
  const [postalCode, setPostalCode] = useState(initialLocation?.postalCode ?? "");
  const [countryCode, setCountryCode] = useState<"BR" | "PY">(
    initialLocation?.countryCode === "PY" || initialCountryCode === "PY" ? "PY" : "BR"
  );
  const [source, setSource] = useState<"geoapify" | "manual_pin" | "sandbox_geocode">(
    initialLocation?.geocodeSource ?? "manual_pin"
  );
  const [pinConfirmed, setPinConfirmed] = useState(initialLocation?.pinConfirmed ?? false);
  const [candidates, setCandidates] = useState<GeocodeCandidate[]>([]);
  const [busy, setBusy] = useState<"search" | "reverse" | "save" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const numLat = Number(latitude);
  const numLng = Number(longitude);
  const safeLat = Number.isFinite(numLat) ? numLat : defaultLat;
  const safeLng = Number.isFinite(numLng) ? numLng : defaultLng;

  async function handleGeocodeSearch() {
    setBusy("search");
    setError(null);
    setMessage(null);
    try {
      const qs = new URLSearchParams({ q: query.trim(), country: countryCode });
      const res = await fetch(`/api/geo/geocode?${qs.toString()}`);
      const data = (await res.json().catch(() => [])) as GeocodeCandidate[];
      if (res.ok && Array.isArray(data) && data.length > 0) {
        setCandidates(data);
        const first = data[0];
        if (first) {
          applyCandidate(first);
        }
      } else {
        setError("Nenhum endereço encontrado para a busca informada.");
      }
    } finally {
      setBusy(null);
    }
  }

  function applyCandidate(item: GeocodeCandidate) {
    setLatitude(String(item.latitude));
    setLongitude(String(item.longitude));
    setFormattedAddress(item.formattedAddress);
    setCity(item.city);
    setStateRegion(item.stateRegion ?? "");
    setPostalCode(item.postalCode ?? "");
    setCountryCode(item.countryCode);
    setSource(item.source);
    setPinConfirmed(false);
    setMessage("Localização carregada no mapa. Arraste o alfinete se necessário e confirme.");
  }

  async function handleReverseGeocode() {
    setBusy("reverse");
    setError(null);
    try {
      const qs = new URLSearchParams({ lat: String(safeLat), lng: String(safeLng) });
      const res = await fetch(`/api/geo/reverse?${qs.toString()}`);
      const data = (await res.json().catch(() => null)) as GeocodeCandidate | null;
      if (res.ok && data) {
        applyCandidate(data);
      } else {
        setError("Falha na geocodificação reversa.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveLocation() {
    setBusy("save");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/branches/${encodeURIComponent(branchId)}/location`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            latitude: safeLat,
            longitude: safeLng,
            formattedAddress: formattedAddress.trim(),
            city: city.trim(),
            stateRegion: stateRegion.trim() || null,
            postalCode: postalCode.trim() || null,
            countryCode,
            geocodeSource: source,
            pinConfirmed
          })
        }
      );
      const data = (await res.json().catch(() => null)) as
        | BranchLocationValue
        | { detail?: { message?: string } }
        | null;
      if (!res.ok || !data || !("branchId" in data)) {
        const msg =
          data && "detail" in data
            ? data.detail?.message
            : "Não foi possível salvar a localização.";
        setError(msg ?? "Falha ao salvar localização.");
        return;
      }
      setMessage("Localização confirmada e salva no mapa da filial.");
      onSaved(data);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className="space-y-3 rounded-xl border border-[#363B42] bg-[#1C1F23] p-4"
      data-testid={`branch-map-picker-${branchId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7]">
          <MapPin className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
          Mapa da Filial: {branchName}
        </span>
        <Badge variant={pinConfirmed ? "ok" : "warning"}>
          {pinConfirmed ? "Alfinete confirmado" : "Confirmação do alfinete pendente"}
        </Badge>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="min-w-[200px] flex-1">
          <Input
            aria-label="Buscar endereço ou cidade (Geoapify)"
            placeholder="Ex.: Av. Paulista, São Paulo ou Asunción"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid={`geo-search-input-${branchId}`}
          />
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={busy === "search"}
          onClick={() => void handleGeocodeSearch()}
          iconLeft={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
          data-testid={`geo-search-btn-${branchId}`}
        >
          Buscar endereço
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={busy === "reverse"}
          onClick={() => void handleReverseGeocode()}
          iconLeft={<Compass className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          Ler endereço do alfinete
        </Button>
      </div>

      {candidates.length > 1 ? (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {candidates.map((cand, idx) => (
            <button
              key={`${cand.latitude}-${cand.longitude}-${idx}`}
              type="button"
              onClick={() => applyCandidate(cand)}
              className="rounded border border-[#363B42] bg-[#282C31] px-2 py-1 text-[#F4F5F7] hover:border-[#FF9140]"
            >
              {cand.city} ({cand.countryCode})
            </button>
          ))}
        </div>
      ) : null}

      <BranchMapCanvas
        latitude={safeLat}
        longitude={safeLng}
        interactive
        onCoordsChange={(nextLat, nextLng) => {
          setLatitude(String(nextLat));
          setLongitude(String(nextLng));
          setSource("manual_pin");
          setPinConfirmed(false);
        }}
      />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Latitude"
          value={latitude}
          onChange={(e) => {
            setLatitude(e.target.value);
            setSource("manual_pin");
            setPinConfirmed(false);
          }}
          data-testid={`branch-lat-input-${branchId}`}
        />
        <Input
          label="Longitude"
          value={longitude}
          onChange={(e) => {
            setLongitude(e.target.value);
            setSource("manual_pin");
            setPinConfirmed(false);
          }}
          data-testid={`branch-lng-input-${branchId}`}
        />
        <Input
          label="Cidade"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          data-testid={`branch-loc-city-input-${branchId}`}
        />
        <Input
          label="UF / Departamento"
          value={stateRegion}
          onChange={(e) => setStateRegion(e.target.value)}
        />
      </div>

      <Input
        label="Endereço completo"
        value={formattedAddress}
        onChange={(e) => setFormattedAddress(e.target.value)}
        data-testid={`branch-address-input-${branchId}`}
      />

      <label className="flex cursor-pointer items-center gap-2 text-xs text-[#F4F5F7]">
        <input
          type="checkbox"
          checked={pinConfirmed}
          onChange={(e) => setPinConfirmed(e.target.checked)}
          data-testid={`branch-pin-confirm-checkbox-${branchId}`}
          className="h-4 w-4 accent-[#FF6B00]"
        />
        Confirmo que o alfinete no mapa representa exatamente o endereço físico desta filial.
      </label>

      {error ? (
        <p className="text-xs text-rose-400" data-testid={`branch-map-error-${branchId}`}>
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="text-xs text-emerald-400" data-testid={`branch-map-success-${branchId}`}>
          {message}
        </p>
      ) : null}

      <Button
        type="button"
        size="sm"
        variant="primary"
        loading={busy === "save"}
        onClick={() => void handleSaveLocation()}
        data-testid={`branch-save-location-btn-${branchId}`}
      >
        Salvar localização e confirmação do alfinete
      </Button>
    </div>
  );
}
