"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { CameraSelfie } from "@/components/kurir/CameraSelfie";
import type { GeoMapTarget } from "@/components/kurir/RealtimeGeoMap";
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

const RealtimeGeoMap = dynamic(
  () => import("@/components/kurir/RealtimeGeoMap"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-60 bg-slate-100 animate-pulse flex items-center justify-center text-xs text-secondary">
        Memuat peta lokasi realtime...
      </div>
    ),
  },
);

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
  const [lastGpsUpdateAt, setLastGpsUpdateAt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);
  const watchIdRef = useRef<number | null>(null);

  const isOut = mode === "clock-out";
  const todayStr = getTodayYmdClient();

  const checkpoints = useMemo(
    () => mySchedule?.checkpoints ?? [],
    [mySchedule?.checkpoints],
  );
  const purposeCheckpoints = useMemo(
    () =>
      checkpoints.filter(
        (cp) => cp.active && (cp.purpose === "both" || cp.purpose === mode),
      ),
    [checkpoints, mode],
  );
  const workLocation = mySchedule?.workLocation ?? null;

  const stopGpsWatch = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== "undefined" &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const startGpsWatch = useCallback(
    (seq: number) => {
      stopGpsWatch();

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

      const handleSuccess = (pos: GeolocationPosition) => {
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
        setLastGpsUpdateAt(new Date().toISOString());
        setGpsStatus("ready");
        setGpsMessage(null);
      };

      const handleError = (geoErr: GeolocationPositionError, allowFallback: boolean) => {
        if (requestSeqRef.current !== seq) return;
        if (geoErr && geoErr.code === 1) {
          setCoords(null);
          setPhotoDataUrl(null);
          setGpsStatus("denied");
          setGpsMessage(
            "Izin akses lokasi GPS ditolak. Aktifkan izin lokasi di pengaturan browser/perangkat, lalu tekan Muat Ulang GPS.",
          );
          return;
        }
        if (allowFallback) {
          stopGpsWatch();
          watchIdRef.current = navigator.geolocation.watchPosition(
            handleSuccess,
            (fallbackErr) => handleError(fallbackErr, false),
            { enableHighAccuracy: false, timeout: 15000, maximumAge: 30000 },
          );
          return;
        }
        setCoords(null);
        setPhotoDataUrl(null);
        setGpsStatus("unavailable");
        setGpsMessage(
          "Sinyal GPS tidak tersedia atau waktu pencarian habis. Pastikan layanan lokasi aktif, lalu coba lagi.",
        );
      };

      // Pelacakan lokasi realtime berkelanjutan (fallback ke low-accuracy jika high-accuracy timeout)
      watchIdRef.current = navigator.geolocation.watchPosition(
        handleSuccess,
        (geoErr) => handleError(geoErr, true),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
      );
    },
    [checkpoints, mode, stopGpsWatch, user.area, workLocation],
  );

  const acquireGps = useCallback(() => {
    const seq = ++requestSeqRef.current;
    setGpsStatus("loading");
    setGpsMessage(null);
    setError(null);
    startGpsWatch(seq);
  }, [startGpsWatch]);

  useEffect(() => {
    const seq = ++requestSeqRef.current;
    startGpsWatch(seq);
    const seqRef = requestSeqRef;
    return () => {
      seqRef.current += 1;
      stopGpsWatch();
    };
  }, [startGpsWatch, stopGpsWatch]);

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

  const nearestTarget = useMemo<GeoMapTarget | null>(() => {
    if (locationCheck?.checkpointId) {
      const matched = purposeCheckpoints.find(
        (cp) => cp.id === locationCheck.checkpointId,
      );
      if (matched) {
        return {
          lat: matched.lat,
          lng: matched.lng,
          name: matched.name,
          radiusMeters: matched.radiusMeters,
        };
      }
    }
    if (purposeCheckpoints[0]) {
      const cp = purposeCheckpoints[0];
      return {
        lat: cp.lat,
        lng: cp.lng,
        name: cp.name,
        radiusMeters: cp.radiusMeters,
      };
    }
    if (workLocation) {
      return {
        lat: workLocation.lat,
        lng: workLocation.lng,
        name: workLocation.name,
        radiusMeters: workLocation.radiusMeters,
      };
    }
    return null;
  }, [locationCheck, purposeCheckpoints, workLocation]);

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
      setError("Silakan ambil foto absensi terlebih dahulu.");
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
    <div className="flex flex-col w-full pb-6">
      {/* Full-Width Teal Hero Band */}
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white pt-5 pb-12 rounded-b-[32px] shadow-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 w-40 h-40 rounded-full bg-teal-300/15 blur-2xl"
        />
        <div className="relative z-10 max-w-2xl mx-auto px-4 sm:px-6 space-y-3.5">
          {/* Top Action Bar */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={onBack}
                aria-label="Kembali ke Beranda"
                data-testid="page-back-btn"
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shadow-xs active:scale-95 transition-all shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-100/90">
                  Absensi Geo-Tagging &amp; Selfie
                </p>
                <h2 className="font-headline font-bold text-lg text-white tracking-tight truncate">
                  {isOut ? "Clock-Out" : "Clock-In"}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={acquireGps}
              disabled={gpsStatus === "loading"}
              aria-label="Muat Ulang Lokasi GPS"
              data-testid="refresh-gps-btn"
              className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shadow-xs transition-colors disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${gpsStatus === "loading" ? "animate-spin" : ""}`}
              />
            </button>
          </div>

          {/* Date & Shift Summary */}
          <div className="rounded-2xl bg-white/12 backdrop-blur-xs border border-white/15 px-3.5 py-2.5 space-y-1">
            <div className="flex items-center gap-2 text-white">
              <CalendarDays className="w-4 h-4 text-teal-200 shrink-0" />
              <p className="font-headline font-bold text-sm">
                Hari Ini, {formatDateId(todayStr)}
              </p>
            </div>
            <p className="text-xs text-teal-100 flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-teal-200 shrink-0" />
              <span className="truncate">{shiftSummaryText}</span>
            </p>
            {isOut && activeShift && (
              <p className="text-[11px] text-emerald-200 font-mono font-semibold pl-5">
                Masuk: {formatTimeWib(activeShift.clockInAt)} •{" "}
                {activeShift.clockInAddress}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="max-w-2xl w-full mx-auto px-4 sm:px-6 -mt-6 relative z-20 space-y-4">

      {/* Langkah 1: Realtime Geo-Tagging Map Card */}
      <section
        data-testid="gps-status-section"
        data-gps-status={gpsStatus}
        data-location-status={locationStatus}
        className="space-y-2.5"
      >
        <div
          className={`relative w-full h-60 rounded-2xl overflow-hidden border bg-slate-100 shadow-xs ${
            isMapError
              ? "border-red-300"
              : isMapValid
                ? "border-primary/40"
                : "border-surface-variant/70"
          }`}
        >
          <RealtimeGeoMap
            lat={coords?.lat ?? null}
            lng={coords?.lng ?? null}
            accuracy={coords?.accuracy ?? null}
            status={locationStatus}
            workLocation={workLocation}
            checkpoints={purposeCheckpoints}
            nearestTarget={nearestTarget}
            className="w-full h-60"
          />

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
            <div className="flex items-center gap-1.5 shrink-0">
              {gpsStatus === "ready" && (
                <span
                  title={
                    lastGpsUpdateAt
                      ? `Diperbarui ${formatTimeWib(lastGpsUpdateAt)}`
                      : "Pelacakan lokasi aktif"
                  }
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[9px] font-bold text-emerald-700"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  LIVE
                </span>
              )}
              {coords && (
                <span className="text-[11px] font-mono text-secondary">
                  Akurasi: {coords.accuracy}m
                </span>
              )}
            </div>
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
            <div className="absolute bottom-2.5 right-13 z-20 rounded-lg bg-white/95 border border-surface-variant/70 px-2.5 py-1 text-[10px] font-mono font-semibold text-on-surface shadow-sm">
              {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}
              {lastGpsUpdateAt ? ` · ${formatTimeWib(lastGpsUpdateAt)}` : ""}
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
              : "Ketuk kotak Attendance Photo untuk membuka kamera sebelum menyimpan."}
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
    </div>
  );
}
