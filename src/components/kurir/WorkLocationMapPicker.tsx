"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Crosshair, ExternalLink, Loader2, LocateFixed } from "lucide-react";

const LeafletLocationPicker = dynamic(
  () => import("@/components/kurir/LeafletLocationPicker"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-56 bg-slate-100 animate-pulse flex items-center justify-center text-xs text-secondary">
        Memuat peta interaktif...
      </div>
    ),
  },
);

const HUB_PRESETS = [
  { name: "Hub Kemang Raya", lat: -6.2615, lng: 106.8142 },
  { name: "Hub Puri Indah", lat: -6.1882, lng: 106.7519 },
  { name: "Hub Cakung", lat: -6.1856, lng: 106.9425 },
  { name: "Hub BSD City", lat: -6.3018, lng: 106.6528 },
  { name: "Hub Margonda", lat: -6.3724, lng: 106.8326 },
] as const;

interface WorkLocationMapPickerProps {
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  onChange: (next: {
    name?: string;
    lat: number;
    lng: number;
    radiusMeters: number;
  }) => void;
}

export function WorkLocationMapPicker({
  name,
  lat,
  lng,
  radiusMeters,
  onChange,
}: WorkLocationMapPickerProps) {
  const [locating, setLocating] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  const safeLat = Number.isFinite(lat) ? lat : -6.2088;
  const safeLng = Number.isFinite(lng) ? lng : 106.8456;
  const safeRadius = Number.isFinite(radiusMeters)
    ? Math.max(20, Math.min(5000, radiusMeters))
    : 150;

  function handleUseCurrentGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsNotice("Browser tidak mendukung geolokasi GPS.");
      return;
    }
    setLocating(true);
    setGpsNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        if (Number.isFinite(nextLat) && Number.isFinite(nextLng)) {
          onChange({ lat: nextLat, lng: nextLng, radiusMeters: safeRadius });
        }
        setLocating(false);
      },
      () => {
        setGpsNotice("Tidak dapat membaca lokasi GPS saat ini.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-secondary flex items-center gap-1">
          <LocateFixed className="w-3.5 h-3.5 text-primary" />
          Klik atau geser pin di peta untuk titik penempatan
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUseCurrentGps}
            disabled={locating}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-primary-fixed/50 hover:bg-primary-fixed text-[11px] font-semibold text-on-primary-fixed-variant disabled:opacity-60 transition-colors"
          >
            {locating ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Crosshair className="w-3 h-3" />
            )}
            Lokasi Saat Ini (GPS)
          </button>
          <a
            href={`https://www.google.com/maps?q=${safeLat},${safeLng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
          >
            Google Maps
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {gpsNotice && (
        <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          {gpsNotice}
        </p>
      )}

      {/* Interactive Realtime OpenStreetMap Picker */}
      <div className="relative w-full h-56 rounded-xl border border-primary/25 overflow-hidden bg-slate-100">
        <LeafletLocationPicker
          lat={safeLat}
          lng={safeLng}
          radiusMeters={safeRadius}
          label={name || "Titik Lokasi"}
          onSelect={(nextLat, nextLng) =>
            onChange({ lat: nextLat, lng: nextLng, radiusMeters: safeRadius })
          }
        />

        {/* Coordinate Overlay */}
        <div className="absolute bottom-2 left-2 z-20 px-2 py-1 rounded-lg bg-surface-container-lowest/95 backdrop-blur-xs border border-surface-variant text-[10px] font-mono text-on-surface pointer-events-none shadow-xs">
          {name || "Titik Lokasi"} · {safeLat.toFixed(5)}, {safeLng.toFixed(5)}{" "}
          · r={safeRadius}m
        </div>
      </div>

      {/* Radius Slider */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-secondary">Radius Sah Absensi</span>
          <span className="font-semibold text-primary">{safeRadius} meter</span>
        </div>
        <input
          type="range"
          aria-label="Atur radius lokasi kerja dalam meter"
          min={50}
          max={1000}
          step={10}
          value={Math.min(1000, Math.max(50, safeRadius))}
          onChange={(e) =>
            onChange({
              lat: safeLat,
              lng: safeLng,
              radiusMeters: Number.parseInt(e.target.value, 10),
            })
          }
          className="w-full accent-primary-container cursor-pointer"
        />
      </div>

      {/* Quick Hub Presets */}
      <div className="flex flex-wrap gap-1.5">
        {HUB_PRESETS.map((hub) => (
          <button
            key={hub.name}
            type="button"
            onClick={() =>
              onChange({
                name: hub.name,
                lat: hub.lat,
                lng: hub.lng,
                radiusMeters: safeRadius,
              })
            }
            className="px-2 py-1 rounded-lg bg-surface-container-lowest hover:bg-primary-fixed/40 border border-surface-variant text-[10px] font-semibold text-on-surface transition-colors"
          >
            {hub.name}
          </button>
        ))}
      </div>
    </div>
  );
}
