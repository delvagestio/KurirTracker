"use client";

import { MapPin, MapPinOff } from "lucide-react";
import {
  COMPLIANCE_STATUS_META,
  getLocationBadge,
} from "@/lib/compliance-ui";
import { cn } from "@/lib/utils";
import type {
  ComplianceStatus,
  LocationVerificationStatus,
} from "@/types/compliance";

interface ComplianceStatusBadgeProps {
  status: ComplianceStatus;
  size?: "sm" | "md";
  compact?: boolean;
  showIcon?: boolean;
  className?: string;
}

/**
 * Label status kehadiran/kesesuaian berwarna untuk seluruh 7 status PRD:
 * Terjadwal, Hadir, Terlambat, Belum Clock-In, Tidak Hadir, Izin, dan Di Luar Jadwal.
 */
export function ComplianceStatusBadge({
  status,
  size = "sm",
  compact = false,
  showIcon = true,
  className,
}: ComplianceStatusBadgeProps) {
  const meta = COMPLIANCE_STATUS_META[status];
  const Icon = meta.Icon;
  const label = compact ? meta.shortLabel : meta.label;

  return (
    <span
      title={meta.description}
      data-status={status}
      className={cn(
        "inline-flex items-center rounded-full font-semibold border whitespace-nowrap shrink-0",
        size === "md"
          ? "gap-1.5 px-3 py-1 text-xs"
          : "gap-1 px-2.5 py-0.5 text-[11px]",
        meta.badgeClass,
        className,
      )}
    >
      {showIcon && (
        <Icon
          className={size === "md" ? "w-3.5 h-3.5 shrink-0" : "w-3 h-3 shrink-0"}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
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
