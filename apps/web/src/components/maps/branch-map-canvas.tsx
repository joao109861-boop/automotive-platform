"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface MapBranchPin {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  verified?: boolean;
}

interface BranchMapCanvasProps {
  latitude: number;
  longitude: number;
  interactive?: boolean;
  pins?: MapBranchPin[];
  heightClassName?: string;
  onCoordsChange?: (lat: number, lng: number) => void;
}

function createPinIcon(verified?: boolean): L.DivIcon {
  const fill = verified ? "#22c55e" : "#FF6B00";
  return L.divIcon({
    className: "ap-leaflet-pin",
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:${fill};border:3px solid #121416;box-shadow:0 2px 8px rgba(0,0,0,0.6);"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11]
  });
}

export default function BranchMapCanvas({
  latitude,
  longitude,
  interactive = true,
  pins,
  heightClassName = "h-72",
  onCoordsChange
}: BranchMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onCoordsChangeRef = useRef(onCoordsChange);

  useEffect(() => {
    onCoordsChangeRef.current = onCoordsChange;
  }, [onCoordsChange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [latitude, longitude],
      zoom: interactive ? 14 : 11,
      zoomControl: true
    });
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(map);

    if (interactive) {
      const marker = L.marker([latitude, longitude], {
        draggable: true,
        icon: createPinIcon(false)
      }).addTo(map);
      markerRef.current = marker;

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        onCoordsChangeRef.current?.(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });

      map.on("click", (ev: L.LeafletMouseEvent) => {
        const nextLat = Number(ev.latlng.lat.toFixed(6));
        const nextLng = Number(ev.latlng.lng.toFixed(6));
        marker.setLatLng([nextLat, nextLng]);
        onCoordsChangeRef.current?.(nextLat, nextLng);
      });
    } else if (pins && pins.length > 0) {
      const bounds = L.latLngBounds([]);
      for (const pin of pins) {
        const marker = L.marker([pin.latitude, pin.longitude], {
          draggable: false,
          icon: createPinIcon(pin.verified)
        }).addTo(map);
        marker.bindPopup(
          `<strong>${pin.label.replace(/</g, "&lt;")}</strong>${pin.verified ? "<br/>Loja Física Verificada" : ""}`
        );
        bounds.extend([pin.latitude, pin.longitude]);
      }
      if (pins.length > 1) {
        map.fitBounds(bounds, { padding: [32, 32], maxZoom: 13 });
      }
    }

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Initialize map once; coordinate updates below sync marker & center.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive]);

  useEffect(() => {
    if (!interactive || !mapRef.current || !markerRef.current) return;
    markerRef.current.setLatLng([latitude, longitude]);
    mapRef.current.panTo([latitude, longitude], { animate: false });
  }, [interactive, latitude, longitude]);

  return (
    <div
      ref={containerRef}
      data-testid="leaflet-map-canvas"
      className={`w-full overflow-hidden rounded-lg border border-[#363B42] bg-[#121416] ${heightClassName}`}
    />
  );
}
