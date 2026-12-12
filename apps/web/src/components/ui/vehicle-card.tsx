"use client";

import Image from "next/image";
import { Heart, MapPin, Repeat } from "lucide-react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { DemoVehicleCardItem } from "@/data/demo-showcase";
import { formatMileageKm, formatMinorCurrency } from "@/lib/format";
import { Badge } from "./badge";
import { Button } from "./button";

export interface VehicleCardProps {
  vehicle: DemoVehicleCardItem;
  locale: SupportedLocale;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onQuickView: (vehicle: DemoVehicleCardItem) => void;
  labels: {
    syntheticBadge: string;
    acceptsExchange: string;
    directSale: string;
    matchScore: string;
    favoriteAdd: string;
    favoriteRemove: string;
    quickView: string;
  };
}

export function VehicleCard({
  vehicle,
  locale,
  isFavorite,
  onToggleFavorite,
  onQuickView,
  labels
}: VehicleCardProps) {
  const formattedPrice = formatMinorCurrency(vehicle.amountMinor, vehicle.currencyCode, locale);
  const formattedKm = formatMileageKm(vehicle.mileageKm, locale);
  const altText = locale === "es-PY" ? vehicle.imageAltEs : vehicle.imageAltPt;

  return (
    <article
      data-testid={`vehicle-card-${vehicle.id}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-[#363B42] bg-[#282C31] transition-colors hover:border-[#454C55]"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#1C1F23]">
        <Image
          src={vehicle.imagePath}
          alt={altText}
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <div className="absolute left-3 right-14 top-3 flex flex-wrap gap-1.5">
          <Badge variant="synthetic">{labels.syntheticBadge}</Badge>
          {vehicle.matchScore !== null ? (
            <Badge variant="accent">
              {labels.matchScore}: {vehicle.matchScore}%
            </Badge>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => onToggleFavorite(vehicle.id)}
          aria-pressed={isFavorite}
          aria-label={isFavorite ? labels.favoriteRemove : labels.favoriteAdd}
          data-testid={`favorite-btn-${vehicle.id}`}
          className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] ${
            isFavorite
              ? "border-[#FF6B00] bg-[#FF6B00] text-[#121416]"
              : "border-[#363B42] bg-[#121416]/80 text-[#F4F5F7] hover:border-[#FF9140]"
          }`}
        >
          <Heart className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#F4F5F7]">{vehicle.title}</h3>
              <p className="text-xs text-[#969DA6]">{vehicle.version}</p>
            </div>
          </div>

          <p className="mt-3 text-xl font-bold tracking-tight text-[#F4F5F7] tabular-nums">
            {formattedPrice}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#969DA6] tabular-nums">
            <span>{vehicle.year}</span>
            <span aria-hidden="true">·</span>
            <span>{formattedKm}</span>
            <span aria-hidden="true">·</span>
            <span>{vehicle.fuel}</span>
          </div>

          <p className="mt-2 flex items-center gap-1.5 text-xs text-[#969DA6]">
            <MapPin className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
            <span>{vehicle.locationLabel}</span>
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#363B42] pt-3">
          {vehicle.acceptsExchange ? (
            <Badge variant="ok">
              <Repeat className="h-3 w-3" aria-hidden="true" />
              {labels.acceptsExchange}
            </Badge>
          ) : (
            <Badge variant="default">{labels.directSale}</Badge>
          )}
          <Button variant="outline" size="sm" onClick={() => onQuickView(vehicle)}>
            {labels.quickView}
          </Button>
        </div>
      </div>
    </article>
  );
}
