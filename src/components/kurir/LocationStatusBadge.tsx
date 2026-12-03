"use client";

import { MapPin, MapPinOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LocationVerificationStatus } from "@/types/kurir";

export function getLocationBadge(status: LocationVerificationStatus): {
  label: string;
  className: string;
  isWarning: boolean;
} {
  switch (status) {
    case "valid":
      return {
        label: "Dalam Radius",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
        isWarning: false,
      };
    case "outside_radius":
      return {
        label: "Di Luar Lokasi",
        className: "bg-rose-50 text-rose-700 border-rose-200",
        isWarning: true,
      };
    case "location_unavailable":
      return {
        label: "Lokasi Tidak Terbaca",
        className: "bg-amber-50 text-amber-800 border-amber-200",
        isWarning: true,
      };
    case "unconfigured":
    default:
      return {
        label: "Tanpa Geofence",
        className: "bg-slate-100 text-slate-600 border-slate-200",
        isWarning: false,
      };
  }
}

interface LocationStatusBadgeProps {
  status: LocationVerificationStatus;
  size?: "xs" | "sm";
  className?: string;
}

export function LocationStatusBadge({
  status,
  size = "sm",
  className,
}: LocationStatusBadgeProps) {
  const badge = getLocationBadge(status);

  return (
    <span
      data-location-status={status}
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-semibold border whitespace-nowrap shrink-0",
        size === "xs"
          ? "px-2 py-0.5 text-[10px]"
          : "px-2.5 py-0.5 text-[11px]",
        badge.className,
        className,
      )}
    >
      {badge.isWarning ? (
        <MapPinOff className="w-3 h-3 shrink-0" aria-hidden="true" />
      ) : (
        <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
      )}
      <span>{badge.label}</span>
    </span>
  );
}
