"use client";

import dynamic from "next/dynamic";
import { MapPin, Route, ShieldCheck } from "lucide-react";
import { formatDistanceMeters } from "@/lib/geo-distance";
import type { EnrichedAttendanceRecord, RouteLegSummary } from "@/types/kurir";

const RouteLeafletMap = dynamic(
  () => import("@/components/kurir/RouteLeafletMap"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-52 bg-slate-100 animate-pulse flex items-center justify-center text-xs text-secondary">
        Memuat peta OpenStreetMap...
      </div>
    ),
  },
);

interface MapClusterCardProps {
  records: EnrichedAttendanceRecord[];
  routeLegs?: RouteLegSummary[];
  title?: string;
  compact?: boolean;
}

export function MapClusterCard({
  records,
  routeLegs = [],
  title = "Peta Rute & Sebaran GPS Kurir",
  compact = false,
}: MapClusterCardProps) {
  const validRecords = records.filter(
    (r) =>
      Number.isFinite(r.clockOutLat ?? r.clockInLat) &&
      Number.isFinite(r.clockOutLng ?? r.clockInLng),
  );
  const totalDistanceMeters =
    routeLegs.length > 0
      ? routeLegs[routeLegs.length - 1]?.cumulativeDistanceMeters ?? 0
      : validRecords.reduce((sum, r) => sum + (r.totalDistanceMeters ?? 0), 0);

  const pointCount =
    routeLegs.length > 0 ? routeLegs.length : validRecords.length;

  return (
    <section
      data-testid="map-cluster-card"
      className="rounded-2xl overflow-hidden bg-surface-container-lowest shadow-sm border border-surface-variant/60 flex flex-col print-break-avoid"
    >
      <div className="px-4 py-3 flex items-center justify-between border-b border-surface-variant/60 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
            {routeLegs.length > 0 ? (
              <Route className="w-4 h-4" />
            ) : (
              <MapPin className="w-4 h-4" />
            )}
          </div>
          <h2 className="text-xs font-headline font-bold text-on-surface truncate">
            {title}
          </h2>
        </div>
        <span className="text-[11px] font-semibold text-primary bg-primary-fixed/60 px-2.5 py-0.5 rounded-full shrink-0">
          {pointCount} Titik
        </span>
      </div>

      <div className="relative w-full bg-slate-100 overflow-hidden">
        {pointCount === 0 ? (
          <div
            className={`w-full ${compact ? "h-44" : "h-52"} flex items-center justify-center px-4 text-center`}
          >
            <span className="text-xs font-medium text-secondary bg-white/90 px-3 py-2 rounded-xl border border-surface-variant/60">
              Belum ada koordinat rute atau absensi pada periode ini.
            </span>
          </div>
        ) : (
          <RouteLeafletMap
            routeLegs={routeLegs}
            records={routeLegs.length > 0 ? [] : validRecords}
            heightClassName={compact ? "h-44" : "h-56"}
          />
        )}
      </div>

      <div className="px-4 py-2 bg-surface-container-low flex items-center justify-between gap-2 text-[11px] text-secondary font-medium">
        <div className="flex items-center gap-1.5 min-w-0">
          <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="truncate">
            Peta GPS Real ({pointCount} titik)
          </span>
        </div>
        {totalDistanceMeters > 0 && (
          <span className="font-mono font-bold text-primary shrink-0">
            {formatDistanceMeters(totalDistanceMeters)}
          </span>
        )}
      </div>
    </section>
  );
}
