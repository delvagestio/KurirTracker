"use client";

import { useMemo } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { LocationStatusBadge } from "@/components/kurir/ComplianceStatusBadge";
import { verifyAttendanceLocation } from "@/lib/location-verification";
import type {
  CheckpointPurpose,
  CourierCheckpoint,
} from "@/types/courier-settings";

const DEFAULT_PREVIEW_CHECKPOINTS: CourierCheckpoint[] = [
  {
    id: "cp-default-hub",
    name: "Hub Utama Kemang",
    lat: -6.261493,
    lng: 106.8106,
    radiusMeters: 150,
    purpose: "both",
    active: true,
  },
];

interface ClockLocationVerificationCardProps {
  lat: number;
  lng: number;
  accuracy: number;
  mode: Exclude<CheckpointPurpose, "both">;
  checkpoints?: CourierCheckpoint[];
}

export function ClockLocationVerificationCard({
  lat,
  lng,
  accuracy,
  mode,
  checkpoints = DEFAULT_PREVIEW_CHECKPOINTS,
}: ClockLocationVerificationCardProps) {
  const verification = useMemo(
    () =>
      verifyAttendanceLocation({
        lat,
        lng,
        accuracy,
        purpose: mode,
        checkpoints,
      }),
    [lat, lng, accuracy, mode, checkpoints],
  );

  const isWarning =
    verification.locationStatus === "outside_radius" ||
    verification.locationStatus === "location_unavailable";

  return (
    <div
      data-testid="clock-location-verification"
      className={`rounded-xl border p-3 space-y-1.5 text-xs ${
        isWarning
          ? "bg-amber-50/80 border-amber-200 text-amber-950"
          : "bg-emerald-50/70 border-emerald-200 text-emerald-950"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold inline-flex items-center gap-1.5">
          {isWarning ? (
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          Verifikasi Checkpoint
        </span>
        <LocationStatusBadge
          status={verification.locationStatus}
          size="xs"
        />
      </div>

      <p className="text-[11px] leading-relaxed">{verification.reason}</p>

      {verification.checkpointName && (
        <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px]">
          <div className="p-2 rounded-lg bg-white/80 border border-black/5">
            <p className="text-secondary">Checkpoint</p>
            <p className="font-semibold text-on-surface truncate mt-0.5">
              {verification.checkpointName}
            </p>
          </div>
          <div className="p-2 rounded-lg bg-white/80 border border-black/5">
            <p className="text-secondary">Jarak</p>
            <p className="font-semibold text-on-surface mt-0.5">
              {verification.distanceMeters !== null
                ? `${verification.distanceMeters} m`
                : "-"}
            </p>
          </div>
          <div className="p-2 rounded-lg bg-white/80 border border-black/5">
            <p className="text-secondary">Radius / GPS</p>
            <p className="font-semibold text-on-surface mt-0.5">
              {verification.checkpointRadiusMeters ?? "-"}m / ±
              {Math.round(accuracy)}m
            </p>
          </div>
        </div>
      )}

      {isWarning && (
        <p className="text-[10px] font-medium text-amber-800">
          Absensi tidak diblokir — Anda tetap dapat mengirim{" "}
          {mode === "clock-out" ? "Clock-Out" : "Clock-In"} dan lokasi akan
          ditandai untuk ditinjau Owner.
        </p>
      )}
    </div>
  );
}
