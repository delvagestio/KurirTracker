"use client";

import { useMemo, useState } from "react";
import { MapPin, ShieldCheck } from "lucide-react";
import type { EnrichedAttendanceRecord } from "@/types/kurir";

interface MapClusterCardProps {
  records: EnrichedAttendanceRecord[];
  title?: string;
  compact?: boolean;
}

const FALLBACK_SLOTS = [
  { top: 28, left: 24 },
  { top: 50, left: 54 },
  { top: 70, left: 28 },
  { top: 32, left: 74 },
  { top: 74, left: 68 },
  { top: 44, left: 38 },
];

export function MapClusterCard({
  records,
  title = "Sebaran Titik GPS Kurir",
  compact = false,
}: MapClusterCardProps) {
  const pins = useMemo(() => records.slice(0, 6), [records]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activePin = pins.find((p) => p.id === selectedId) ?? pins[0] ?? null;

  const positionedPins = useMemo(() => {
    if (pins.length === 0) return [];
    const points = pins.map((rec) => ({
      rec,
      lat: rec.clockOutLat ?? rec.clockInLat,
      lng: rec.clockOutLng ?? rec.clockInLng,
    }));

    const lats = points.map((p) => p.lat);
    const lngs = points.map((p) => p.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = maxLat - minLat;
    const lngSpan = maxLng - minLng;

    return points.map((pt, idx) => {
      if (pins.length === 1 || (latSpan < 0.0005 && lngSpan < 0.0005)) {
        const slot = FALLBACK_SLOTS[idx % FALLBACK_SLOTS.length];
        return { ...pt, top: `${slot.top}%`, left: `${slot.left}%` };
      }

      const normX = lngSpan > 0.0005 ? (pt.lng - minLng) / lngSpan : 0.5;
      const normY = latSpan > 0.0005 ? 1 - (pt.lat - minLat) / latSpan : 0.5;
      const leftPct = Math.round(16 + normX * 68);
      const topPct = Math.round(24 + normY * 54);
      return { ...pt, top: `${topPct}%`, left: `${leftPct}%` };
    });
  }, [pins]);

  return (
    <section
      data-testid="map-cluster-card"
      className="rounded-2xl overflow-hidden bg-surface-container-lowest shadow-sm border border-surface-variant/60 flex flex-col print-break-avoid"
    >
      <div className="px-4 py-3 flex items-center justify-between border-b border-surface-variant/60 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <h2 className="text-xs font-headline font-bold text-on-surface truncate">
            {title}
          </h2>
        </div>
        <span className="text-[11px] font-semibold text-primary bg-primary-fixed/60 px-2.5 py-0.5 rounded-full shrink-0">
          {pins.length} / maks 6 Titik
        </span>
      </div>

      <div
        className={`relative w-full ${compact ? "h-44" : "h-52 lg:h-64"} bg-slate-100 overflow-hidden`}
      >
        <svg
          className="absolute inset-0 w-full h-full"
          fill="none"
          preserveAspectRatio="none"
          viewBox="0 0 380 200"
          role="img"
          aria-label="Peta vektor sebaran titik lokasi absensi kurir"
        >
          <rect fill="#F1F5F9" height="200" width="380" />
          <path
            d="M-10,30 Q90,70 170,120 T390,140"
            fill="none"
            stroke="#CBD5E1"
            strokeLinecap="round"
            strokeWidth="12"
          />
          <path d="M0,80 L380,110" stroke="#E2E8F0" strokeWidth="7" />
          <path d="M120,0 L200,200" stroke="#E2E8F0" strokeWidth="6" />
          <path d="M40,190 L340,10" stroke="#E2E8F0" strokeWidth="4" />
          <path d="M260,0 L290,200" stroke="#E2E8F0" strokeWidth="4.5" />
          <path d="M80,110 L310,180" stroke="#FFFFFF" strokeWidth="3" />
          <path
            d="M20,160 Q180,90 370,40"
            stroke="#CBD5E1"
            strokeDasharray="8 4"
            strokeWidth="5"
          />
        </svg>

        <div className="absolute top-2.5 left-2.5 right-2.5 bg-white/90 backdrop-blur-md rounded-xl px-3 py-1.5 flex items-center justify-between shadow-xs text-[10px] font-semibold text-on-surface">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-primary-container" />
            <span>Clock-In (Aktif)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
            <span>Clock-Out (Selesai)</span>
          </div>
        </div>

        {positionedPins.length === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center px-4 text-center">
            <span className="text-xs font-medium text-secondary bg-white/85 px-3 py-1.5 rounded-xl border border-surface-variant/60">
              Belum ada koordinat absensi pada filter ini.
            </span>
          </div>
        ) : (
          positionedPins.map(({ rec, top, left }) => {
            const isOut = Boolean(rec.clockOutAt);
            const isSelected = activePin?.id === rec.id;
            return (
              <button
                key={rec.id}
                type="button"
                data-testid="map-cluster-pin"
                onClick={() => setSelectedId(rec.id)}
                aria-label={`Lokasi ${rec.courierName} (${rec.employeeId})`}
                style={{ top, left }}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center focus:outline-none group"
              >
                {isSelected && (
                  <div className="bg-slate-900/90 text-white text-[10px] font-mono px-2 py-0.5 rounded shadow mb-1 whitespace-nowrap">
                    {rec.courierName.split(" ")[0]} • {rec.employeeId}
                  </div>
                )}
                <div className="relative flex items-center justify-center">
                  {!isOut && (
                    <span className="absolute w-6 h-6 rounded-full bg-primary-container/30 animate-ping" />
                  )}
                  <span
                    className={`w-5 h-5 rounded-full border-2 border-white shadow-md flex items-center justify-center text-[9px] font-bold text-white transition-transform group-hover:scale-110 ${
                      isOut ? "bg-amber-600" : "bg-primary-container"
                    } ${isSelected ? "ring-2 ring-slate-900/40 scale-110" : ""}`}
                  >
                    {rec.courierName.slice(0, 1)}
                  </span>
                </div>
              </button>
            );
          })
        )}

        {activePin && (
          <div className="absolute bottom-2.5 right-2.5 left-2.5 sm:left-auto bg-slate-900/85 backdrop-blur-sm text-white text-[10px] font-mono px-2.5 py-1 rounded-md flex items-center justify-between gap-2">
            <span className="truncate font-sans font-medium">
              {activePin.clockOutAddress || activePin.clockInAddress}
            </span>
            <span className="shrink-0">
              {(activePin.clockOutLat ?? activePin.clockInLat).toFixed(4)},{" "}
              {(activePin.clockOutLng ?? activePin.clockInLng).toFixed(4)}
            </span>
          </div>
        )}
      </div>

      <div className="px-4 py-2 bg-surface-container-low flex items-center justify-between gap-2 text-[11px] text-secondary font-medium">
        <div className="flex items-center gap-1.5 min-w-0">
          <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="truncate">
            Geo-tagging terverifikasi Firebase RTDB ({records.length} catatan)
          </span>
        </div>
      </div>
    </section>
  );
}
