"use client";

import { ExternalLink, LocateFixed, MapPin } from "lucide-react";

const HUB_PRESETS = [
  { name: "Hub Kemang Raya", lat: -6.2615, lng: 106.8142 },
  { name: "Hub Puri Indah", lat: -6.1882, lng: 106.7519 },
  { name: "Hub Cakung", lat: -6.1856, lng: 106.9425 },
  { name: "Hub BSD City", lat: -6.3018, lng: 106.6528 },
  { name: "Hub Margonda", lat: -6.3724, lng: 106.8326 },
] as const;

// Bounding box Jabodetabek untuk pemetaan klik interaktif
const BOUNDS = {
  minLat: -6.45,
  maxLat: -6.08,
  minLng: 106.58,
  maxLng: 107.06,
};

function projectToPercent(lat: number, lng: number): { x: number; y: number } {
  const x =
    ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * 100;
  const y =
    ((BOUNDS.maxLat - lat) / (BOUNDS.maxLat - BOUNDS.minLat)) * 100;
  return {
    x: Math.max(6, Math.min(94, x)),
    y: Math.max(8, Math.min(92, y)),
  };
}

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
  const safeLat = Number.isFinite(lat) ? lat : -6.2088;
  const safeLng = Number.isFinite(lng) ? lng : 106.8456;
  const safeRadius = Number.isFinite(radiusMeters)
    ? Math.max(20, Math.min(5000, radiusMeters))
    : 150;
  const pin = projectToPercent(safeLat, safeLng);
  // Visual radius indicator scaled smoothly from 14px to 56px
  const visualRadiusPx = Math.round(
    14 + (Math.min(safeRadius, 1000) / 1000) * 42,
  );

  function handleCanvasClick(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const nextLng = Number(
      (BOUNDS.minLng + relX * (BOUNDS.maxLng - BOUNDS.minLng)).toFixed(6),
    );
    const nextLat = Number(
      (BOUNDS.maxLat - relY * (BOUNDS.maxLat - BOUNDS.minLat)).toFixed(6),
    );
    onChange({ lat: nextLat, lng: nextLng, radiusMeters: safeRadius });
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-secondary flex items-center gap-1">
          <LocateFixed className="w-3.5 h-3.5 text-primary" />
          Klik pada peta untuk memindahkan titik lokasi
        </span>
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

      {/* Interactive Grid Map Canvas */}
      <div
        role="application"
        aria-label="Peta pemilih lokasi kerja dan radius"
        onClick={handleCanvasClick}
        className="relative w-full h-44 rounded-xl border border-primary/25 bg-gradient-to-br from-teal-50 via-surface-container-low to-sky-50 overflow-hidden cursor-crosshair select-none"
      >
        {/* Subtle coordinate grid lines */}
        <svg
          className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern
              id="kurir-map-grid"
              width="28"
              height="28"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 28 0 L 0 0 0 28"
                fill="none"
                stroke="#0f766e"
                strokeWidth="0.6"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#kurir-map-grid)" />
        </svg>

        {/* Radius Circle + Center Pin */}
        <div
          style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
          className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center"
        >
          <div
            style={{
              width: `${visualRadiusPx * 2}px`,
              height: `${visualRadiusPx * 2}px`,
            }}
            className="rounded-full bg-primary/15 border-2 border-primary/60 transition-all duration-200"
          />
          <div className="absolute w-7 h-7 rounded-full bg-primary-container text-white shadow-md flex items-center justify-center">
            <MapPin className="w-4 h-4" />
          </div>
        </div>

        {/* Coordinate Overlay */}
        <div className="absolute bottom-2 left-2 px-2 py-1 rounded-lg bg-surface-container-lowest/90 backdrop-blur-xs border border-surface-variant text-[10px] font-mono text-on-surface pointer-events-none">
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
