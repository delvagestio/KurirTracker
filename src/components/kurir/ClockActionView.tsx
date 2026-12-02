"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { CameraSelfie } from "@/components/kurir/CameraSelfie";
import {
  formatDateId,
  formatTimeWib,
  getTodayYmdClient,
  isUnauthorizedError,
  kurirApi,
} from "@/lib/kurir-client-api";
import { verifyAttendanceLocation } from "@/lib/location-verification";
import type {
  EnrichedAttendanceRecord,
  SafeKurirUser,
  SlaConfig,
} from "@/types/kurir";
import type { MyScheduleOverviewResponse } from "@/types/schedule";

type GpsStatus = "loading" | "ready" | "denied" | "unavailable";

interface ResolvedCoords {
  lat: number;
  lng: number;
  accuracy: number;
  addressLabel: string;
}

interface ClockActionViewProps {
  mode: "clock-in" | "clock-out";
  user: SafeKurirUser;
  activeShift: EnrichedAttendanceRecord | null;
  mySchedule?: MyScheduleOverviewResponse | null;
  slaConfig?: SlaConfig;
  onBack: () => void;
  onSuccess: () => Promise<void> | void;
  onSessionExpired: (message?: string) => void;
}

export function ClockActionView({
  mode,
  user,
  activeShift,
  mySchedule,
  slaConfig,
  onBack,
  onSuccess,
  onSessionExpired,
}: ClockActionViewProps) {
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [showCoords, setShowCoords] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("loading");
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [coords, setCoords] = useState<ResolvedCoords | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const isOut = mode === "clock-out";
  const todayStr = getTodayYmdClient();

  const checkpoints = useMemo(
    () => mySchedule?.checkpoints ?? [],
    [mySchedule?.checkpoints],
  );
  const workLocation = mySchedule?.workLocation ?? null;

  const requestCurrentPosition = useCallback(
    (seq: number) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        queueMicrotask(() => {
          if (requestSeqRef.current !== seq) return;
          setCoords(null);
          setPhotoDataUrl(null);
          setGpsStatus("unavailable");
          setGpsMessage(
            "Perangkat atau browser ini tidak mendukung layanan lokasi GPS. Gunakan perangkat dengan GPS aktif.",
          );
        });
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (requestSeqRef.current !== seq) return;
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            setCoords(null);
            setPhotoDataUrl(null);
            setGpsStatus("unavailable");
            setGpsMessage(
              "Koordinat GPS tidak valid. Silakan muat ulang lokasi.",
            );
            return;
          }
          const accuracy = Math.max(0, Math.round(pos.coords.accuracy || 10));
          const check = verifyAttendanceLocation({
            lat,
            lng,
            accuracy,
            purpose: mode,
            checkpoints,
            workLocation,
          });
          if (
            check.locationStatus === "outside_radius" ||
            check.locationStatus === "location_unavailable"
          ) {
            setPhotoDataUrl(null);
          }
          setCoords({
            lat,
            lng,
            accuracy,
            addressLabel:
              check.checkpointName || user.area || "Lokasi Terdeteksi GPS",
          });
          setGpsStatus("ready");
          setGpsMessage(null);
        },
        (geoErr) => {
          if (requestSeqRef.current !== seq) return;
          setCoords(null);
          setPhotoDataUrl(null);
          if (geoErr && geoErr.code === 1) {
            setGpsStatus("denied");
            setGpsMessage(
              "Izin akses lokasi GPS ditolak. Aktifkan izin lokasi di pengaturan browser/perangkat, lalu tekan Muat Ulang GPS.",
            );
          } else {
            setGpsStatus("unavailable");
            setGpsMessage(
              "Sinyal GPS tidak tersedia atau waktu pencarian habis. Pastikan layanan lokasi aktif, lalu coba lagi.",
            );
          }
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
      );
    },
    [checkpoints, mode, user.area, workLocation],
  );

  const acquireGps = useCallback(() => {
    const seq = ++requestSeqRef.current;
    setGpsStatus("loading");
    setGpsMessage(null);
    setError(null);
    requestCurrentPosition(seq);
  }, [requestCurrentPosition]);

  useEffect(() => {
    const seq = ++requestSeqRef.current;
    requestCurrentPosition(seq);
    const seqRef = requestSeqRef;
    return () => {
      seqRef.current += 1;
    };
  }, [requestCurrentPosition]);

  const locationCheck = useMemo(() => {
    if (!coords) return null;
    return verifyAttendanceLocation({
      lat: coords.lat,
      lng: coords.lng,
      accuracy: coords.accuracy,
      purpose: mode,
      checkpoints,
      workLocation,
    });
  }, [coords, mode, checkpoints, workLocation]);

  const locationStatus =
    gpsStatus === "loading"
      ? "loading"
      : gpsStatus === "denied" || gpsStatus === "unavailable"
        ? "location_unavailable"
        : locationCheck?.locationStatus || "unconfigured";

  const isLocationAllowed =
    gpsStatus === "ready" &&
    coords !== null &&
    (locationStatus === "valid" || locationStatus === "unconfigured");

  const canSubmit = !submitting && isLocationAllowed && Boolean(photoDataUrl);

  // Ringkasan shift nyata dari backend
  const defaultArea =
    mySchedule?.defaultShift?.area || user.area || "Area Operasional";
  const defaultLabel = mySchedule?.defaultShift?.label || `Shift ${defaultArea}`;
  const defaultStart =
    mySchedule?.defaultShift?.startTime ||
    slaConfig?.targetMasuk ||
    slaConfig?.clockInDeadline ||
    "08:00";
  const defaultEnd =
    mySchedule?.defaultShift?.endTime || slaConfig?.targetKeluar || "17:00";

  let shiftSummaryText = `Shift: ${defaultLabel} (${defaultStart} - ${defaultEnd})`;
  if (mySchedule?.today?.status === "scheduled" && mySchedule.today.shift) {
    const s = mySchedule.today.shift;
    shiftSummaryText = `Shift: ${s.area || defaultArea} (${s.startTime} - ${s.endTime})`;
  } else if (mySchedule?.today?.status === "on_leave" && mySchedule.today.leave) {
    shiftSummaryText = `Shift: Sedang Izin (${mySchedule.today.leave.type})`;
  }

  let mapBannerText = "Mencari lokasi GPS...";
  if (gpsStatus === "ready" && locationCheck) {
    if (locationCheck.locationStatus === "valid") {
      const targetName =
        locationCheck.checkpointName || workLocation?.name || "Area Tugas";
      const dist =
        typeof locationCheck.distanceMeters === "number"
          ? `${locationCheck.distanceMeters}m`
          : "0m";
      mapBannerText = `Di dalam area penempatan (${dist} dari ${targetName})`;
    } else if (locationCheck.locationStatus === "outside_radius") {
      const targetName =
        locationCheck.checkpointName || workLocation?.name || "Area Tugas";
      const dist =
        typeof locationCheck.distanceMeters === "number"
          ? `${locationCheck.distanceMeters}m`
          : "jauh";
      mapBannerText = `Di luar area penempatan (${dist} dari ${targetName})`;
    } else if (locationCheck.locationStatus === "location_unavailable") {
      mapBannerText = "Lokasi GPS tidak akurat / tidak tersedia";
    } else {
      mapBannerText = "Area penempatan kerja belum diatur";
    }
  } else if (gpsStatus === "denied" || gpsStatus === "unavailable") {
    mapBannerText = "Lokasi GPS tidak akurat / tidak tersedia";
  }

  const isMapError =
    locationStatus === "outside_radius" ||
    locationStatus === "location_unavailable";
  const isMapValid = locationStatus === "valid";

  async function handleSubmit() {
    if (!isLocationAllowed || !coords) {
      setError(
        "Lokasi geo-tagging harus sesuai dengan area penempatan kerja sebelum mengirim absensi.",
      );
      return;
    }
    if (!photoDataUrl) {
      setError(
        "Silakan ambil foto selfie atau kartu verifikasi SVG terlebih dahulu.",
      );
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        photoDataUrl,
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        addressLabel: coords.addressLabel,
        locationNote: note.trim() || null,
      };
      if (isOut) {
        await kurirApi.clockOut(payload);
      } else {
        await kurirApi.clockIn(payload);
      }
      await onSuccess();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onSessionExpired(err instanceof Error ? err.message : undefined);
        return;
      }
      setError(err instanceof Error ? err.message : "Gagal mengirim absensi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col w-full px-4 py-4 space-y-4">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali"
            className="w-10 h-10 rounded-xl bg-surface-container-lowest border border-surface-variant/60 text-on-surface flex items-center justify-center shadow-xs active:scale-95 transition-transform shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="font-headline font-bold text-lg text-on-surface tracking-tight truncate">
            {isOut ? "Clock-Out" : "Clock-In"}
          </h2>
        </div>

        <button
          type="button"
          onClick={acquireGps}
          disabled={gpsStatus === "loading"}
          aria-label="Muat Ulang Lokasi GPS"
          data-testid="refresh-gps-btn"
          className="w-10 h-10 rounded-xl bg-surface-container-lowest border border-surface-variant/60 text-primary flex items-center justify-center shadow-xs hover:bg-surface-container-low transition-colors disabled:opacity-60 shrink-0"
        >
          <RefreshCw
            className={`w-4 h-4 ${gpsStatus === "loading" ? "animate-spin" : ""}`}
          />
        </button>
      </div>

      {/* Date & Shift Summary */}
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-on-surface">
          <CalendarDays className="w-4 h-4 text-primary shrink-0" />
          <p className="font-headline font-bold text-sm">
            Hari Ini, {formatDateId(todayStr)}
          </p>
        </div>
        <p className="text-xs text-secondary flex items-center gap-2">
          <Clock className="w-4 h-4 text-secondary shrink-0" />
          <span className="truncate">{shiftSummaryText}</span>
        </p>
        {isOut && activeShift && (
          <p className="text-[11px] text-primary font-mono font-semibold pl-6">
            Masuk: {formatTimeWib(activeShift.clockInAt)} •{" "}
            {activeShift.clockInAddress}
          </p>
        )}
      </div>

      {/* Langkah 1: Geo-Tagging Map Card */}
      <section
        data-testid="gps-status-section"
        data-gps-status={gpsStatus}
        data-location-status={locationStatus}
        className="space-y-2.5"
      >
        <div
          className={`relative w-full h-52 rounded-2xl overflow-hidden border bg-slate-100 shadow-xs ${
            isMapError
              ? "border-red-300"
              : isMapValid
                ? "border-primary/40"
                : "border-surface-variant/70"
          }`}
        >
          {/* Stylized Street Map SVG */}
          <svg
            className="absolute inset-0 w-full h-full"
            fill="none"
            preserveAspectRatio="none"
            viewBox="0 0 400 220"
            aria-hidden="true"
          >
            <rect fill="#EFECE6" width="400" height="220" />
            <rect fill="#DBEAFE" x="28" y="92" width="46" height="58" rx="4" />
            <path d="M0,48 L400,26" stroke="#FFFFFF" strokeWidth="10" />
            <path d="M0,152 L400,192" stroke="#FFFFFF" strokeWidth="12" />
            <path d="M84,0 L122,220" stroke="#FFFFFF" strokeWidth="9" />
            <path d="M214,0 L188,220" stroke="#FFFFFF" strokeWidth="11" />
            <path d="M318,0 L288,220" stroke="#FFFFFF" strokeWidth="8" />
            <path d="M45,112 L385,78" stroke="#E2E8F0" strokeWidth="6" />
          </svg>

          {/* Geofence Ring */}
          <div
            className={`absolute left-1/2 top-[56%] -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full border-2 border-dashed ${
              isMapError
                ? "border-red-400/70 bg-red-500/10"
                : isMapValid
                  ? "border-primary/60 bg-primary/10"
                  : "border-amber-400/60 bg-amber-500/10"
            }`}
          />

          {/* Center Pin */}
          <div className="absolute left-1/2 top-[56%] -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center">
            <div
              className={`w-10 h-10 rounded-full border-2 border-white shadow-md flex items-center justify-center ${
                isMapError
                  ? "bg-red-600 text-white"
                  : isMapValid
                    ? "bg-primary-container text-white"
                    : "bg-amber-500 text-white"
              }`}
            >
              {gpsStatus === "loading" ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <MapPin className="w-5 h-5" />
              )}
            </div>
            <span className="mt-1 px-2 py-0.5 rounded-full bg-white/95 text-[10px] font-semibold text-on-surface shadow-xs border border-black/5">
              {user.area || "Lokasi Saya"}
            </span>
          </div>

          {/* Floating Status Card at Top of Map */}
          <div
            data-testid="clock-location-verification"
            className={`absolute top-2.5 left-2.5 right-2.5 z-20 rounded-xl bg-white/95 backdrop-blur-sm border px-3 py-2 shadow-sm flex items-center justify-between gap-2 text-xs ${
              isMapError
                ? "border-red-300"
                : isMapValid
                  ? "border-primary/40"
                  : "border-surface-variant"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <MapPin
                className={`w-4 h-4 shrink-0 ${
                  isMapError
                    ? "text-red-600"
                    : isMapValid
                      ? "text-primary-container"
                      : "text-amber-600"
                }`}
              />
              <span
                className={`font-medium leading-snug ${
                  isMapError
                    ? "text-red-700"
                    : isMapValid
                      ? "text-on-surface"
                      : "text-amber-800"
                }`}
              >
                {mapBannerText}
              </span>
            </div>
            {coords && (
              <span className="text-[11px] font-mono text-secondary shrink-0">
                Akurasi: {coords.accuracy}m
              </span>
            )}
          </div>

          {/* Bottom-right Toggle Coordinates Button */}
          <button
            type="button"
            onClick={() => setShowCoords((prev) => !prev)}
            aria-label={
              showCoords ? "Sembunyikan koordinat" : "Tampilkan koordinat"
            }
            className="absolute bottom-2.5 right-2.5 z-20 w-9 h-9 rounded-xl bg-white/95 border border-surface-variant/70 text-secondary hover:text-on-surface shadow-sm flex items-center justify-center transition-colors"
          >
            {showCoords ? (
              <Eye className="w-4 h-4" />
            ) : (
              <EyeOff className="w-4 h-4" />
            )}
          </button>

          {showCoords && coords && (
            <div className="absolute bottom-2.5 left-2.5 z-20 rounded-lg bg-white/95 border border-surface-variant/70 px-2.5 py-1 text-[10px] font-mono font-semibold text-on-surface shadow-sm">
              {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}
            </div>
          )}
        </div>

        {gpsMessage && (
          <div
            role="status"
            data-testid="gps-status-banner"
            className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-900 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>{gpsMessage}</span>
          </div>
        )}
      </section>

      {/* Catatan (Opsional) */}
      <div className="space-y-1.5">
        <label
          htmlFor="attendance-note"
          className="text-xs font-semibold text-on-surface block"
        >
          Catatan
        </label>
        <input
          id="attendance-note"
          data-testid="attendance-note-input"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          placeholder="Tulis catatan di sini (opsional)..."
          className="w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest border border-surface-variant/70 text-sm text-on-surface placeholder:text-secondary/70 focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary"
        />
      </div>

      {/* Langkah 2: Foto Selfie Anda (Terkunci sebelum geo-tagging sesuai) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-on-surface">
            Foto Selfie Anda
          </h3>
          {!isLocationAllowed && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
              <Lock className="w-3 h-3" />
              Menunggu Geo-Tagging
            </span>
          )}
        </div>

        {!isLocationAllowed ? (
          <div
            data-testid="selfie-locked-card"
            className="w-40 h-48 rounded-2xl bg-surface-container-low border border-dashed border-surface-variant flex flex-col items-center justify-center gap-2 text-center p-3 opacity-75 cursor-not-allowed select-none"
          >
            <div className="w-10 h-10 rounded-full bg-surface-container text-secondary flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-on-surface">
              Foto Absensi
            </p>
            <p className="text-[10px] leading-snug text-secondary">
              Sesuaikan lokasi geo-tagging dengan area penempatan kerja terlebih
              dahulu.
            </p>
          </div>
        ) : (
          <CameraSelfie
            mode={mode}
            courierName={user.name}
            photoDataUrl={photoDataUrl}
            onCapture={setPhotoDataUrl}
          />
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      )}

      {!canSubmit && !submitting && (
        <p
          data-testid="submit-gate-hint"
          className="text-[11px] text-center text-secondary font-medium"
        >
          {gpsStatus === "loading"
            ? "Menunggu sinyal GPS siap sebelum mengambil foto absensi..."
            : !isLocationAllowed
              ? "Pengiriman terkunci: pastikan lokasi geo-tagging berada di dalam area penempatan kerja."
              : "Ambil foto selfie atau kartu verifikasi SVG untuk mengaktifkan tombol simpan."}
        </p>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={!canSubmit}
        data-testid="submit-attendance-btn"
        className="w-full h-12 rounded-full bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed"
      >
        <CheckCircle2 className="w-5 h-5" />
        <span>
          {submitting
            ? "Menyimpan..."
            : isOut
              ? "Simpan Clock-Out"
              : "Simpan Clock-In"}
        </span>
      </button>
    </div>
  );
}
