"use client";

import { useEffect } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MapPinOff,
  X,
} from "lucide-react";
import { LocationStatusBadge } from "@/components/kurir/ComplianceStatusBadge";
import { formatDateId, formatTimeWib } from "@/lib/kurir-client-api";
import type { ComplianceBoardItem } from "@/types/compliance";

interface OwnerAttendanceLocationDetailModalProps {
  item: ComplianceBoardItem;
  isReviewed: boolean;
  onToggleReviewed: () => void;
  onClose: () => void;
}

export function OwnerAttendanceLocationDetailModal({
  item,
  isReviewed,
  onToggleReviewed,
  onClose,
}: OwnerAttendanceLocationDetailModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const att = item.attendance;
  if (!att) return null;

  const isWarning =
    att.locationStatus === "outside_radius" ||
    att.locationStatus === "location_unavailable";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail absensi lokasi ${item.courierName}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-surface-container-lowest rounded-2xl border border-surface-variant/60 shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-surface-variant/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.avatarUrl}
              alt={item.courierName}
              className="w-10 h-10 rounded-full object-cover border border-surface-variant shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                Detail Absensi &amp; Lokasi · {formatDateId(item.date)}
              </p>
              <h4 className="font-headline font-bold text-base text-on-surface truncate">
                {item.courierName} ({item.employeeId})
              </h4>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Detail Absensi"
            className="w-8 h-8 rounded-lg bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-secondary shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-secondary font-medium">{item.area}</span>
            <LocationStatusBadge status={att.locationStatus} />
          </div>

          {/* Clock-In / Clock-Out Summary */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl bg-surface-container-low border border-surface-variant/60">
              <p className="text-[10px] font-semibold uppercase text-secondary flex items-center gap-1">
                <Clock className="w-3 h-3 text-primary" />
                Clock-In
              </p>
              <p className="font-headline font-bold text-sm text-on-surface mt-0.5">
                {formatTimeWib(att.clockInAt)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-surface-container-low border border-surface-variant/60">
              <p className="text-[10px] font-semibold uppercase text-secondary flex items-center gap-1">
                <Clock className="w-3 h-3 text-primary" />
                Clock-Out
              </p>
              <p className="font-headline font-bold text-sm text-on-surface mt-0.5">
                {att.clockOutAt ? formatTimeWib(att.clockOutAt) : "Belum keluar"}
              </p>
            </div>
          </div>

          {/* Photo Verification Preview */}
          <div className="rounded-xl border border-surface-variant/60 bg-surface-container-low overflow-hidden">
            {att.clockInPhoto ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={att.clockInPhoto}
                alt={`Swafoto absensi ${item.courierName}`}
                className="w-full h-44 object-cover"
              />
            ) : (
              <div className="h-28 flex flex-col items-center justify-center gap-1 text-secondary">
                <Camera className="w-5 h-5 opacity-60" />
                <span className="text-[11px]">
                  Pratinjau foto swafoto tersedia pada data absensi langsung
                </span>
              </div>
            )}
          </div>

          {/* Coordinate & Checkpoint Details */}
          <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-1.5">
            <p className="font-bold text-on-surface flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-primary" />
              Detail Titik &amp; Checkpoint
            </p>
            <p className="text-secondary">
              Alamat:{" "}
              <span className="text-on-surface font-medium">
                {att.clockInAddress}
              </span>
            </p>
            <p className="text-secondary">
              Koordinat GPS:{" "}
              <span className="font-mono text-on-surface">
                {att.clockInLat.toFixed(5)}, {att.clockInLng.toFixed(5)}
              </span>{" "}
              (akurasi ±{att.clockInAccuracy}m)
            </p>
            <p className="text-secondary">
              Checkpoint:{" "}
              <span className="text-on-surface font-semibold">
                {att.checkpointName || "Belum dikonfigurasi"}
              </span>
              {att.distanceMeters !== null && ` · jarak ${att.distanceMeters}m`}
              {att.checkpointRadiusMeters !== null &&
                ` / radius ${att.checkpointRadiusMeters}m`}
            </p>
          </div>

          {att.locationStatus === "outside_radius" && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
              <MapPinOff className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>
                Koordinat berada di luar radius checkpoint yang ditetapkan.
                Absensi tetap tersimpan dan ditandai untuk peninjauan owner.
              </span>
            </div>
          )}

          {att.locationStatus === "location_unavailable" && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div className="space-y-0.5">
                  <p className="font-bold">Lokasi Tidak Terbaca (GPS Kasar)</p>
                  <p className="text-[11px] leading-relaxed">
                    Akurasi GPS perangkat (<strong>±{att.clockInAccuracy}m</strong>)
                    lebih kasar daripada radius checkpoint (
                    <strong>{att.checkpointRadiusMeters ?? "-"}m</strong>),
                    sehingga sistem tidak dapat memastikan posisi berada di dalam
                    atau di luar titik.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-amber-200/80 text-[11px]">
                <div className="px-2.5 py-1.5 rounded-lg bg-white/80">
                  <span className="text-amber-800 block text-[10px]">
                    Akurasi GPS
                  </span>
                  <strong className="text-amber-950 font-mono">
                    ±{att.clockInAccuracy} m
                  </strong>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-white/80">
                  <span className="text-amber-800 block text-[10px]">
                    Ambang Radius CP
                  </span>
                  <strong className="text-amber-950 font-mono">
                    {att.checkpointRadiusMeters ?? "-"} m
                  </strong>
                </div>
              </div>
              <p className="text-[10px] text-amber-900/90">
                Saran tinjauan: verifikasi foto swafoto dan jam clock-in kurir
                sebelum menandai selesai ditinjau.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-surface-variant/60 bg-surface-container-lowest flex flex-wrap items-center gap-2">
          <a
            href={`https://www.google.com/maps?q=${att.clockInLat},${att.clockInLng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 h-9 px-3 rounded-xl bg-primary-container text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Buka Google Maps
          </a>
          {isWarning && (
            <button
              type="button"
              onClick={onToggleReviewed}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
                isReviewed
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-surface-container-low text-on-surface border-surface-variant hover:bg-surface-container"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isReviewed ? "Sudah Ditinjau" : "Tandai Ditinjau"}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
