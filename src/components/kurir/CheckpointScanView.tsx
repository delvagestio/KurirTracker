"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  LogIn,
  MapPin,
  MapPinCheck,
  RefreshCw,
  Route,
} from "lucide-react";
import { PhotoCaptureCard } from "@/components/kurir/PhotoCaptureCard";
import {
  formatCoordPair,
  formatDistanceMeters,
} from "@/lib/geo-distance";
import {
  formatDateId,
  formatTimeWib,
  isUnauthorizedError,
  kurirApi,
} from "@/lib/kurir-client-api";
import type {
  CheckpointLogRecord,
  EnrichedAttendanceRecord,
  SafeKurirUser,
} from "@/types/kurir";

const RealtimeGeoMap = dynamic(
  () => import("@/components/kurir/RealtimeGeoMap"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-52 bg-slate-100 animate-pulse flex items-center justify-center text-xs text-secondary">
        Memuat peta lokasi realtime...
      </div>
    ),
  },
);

type GpsStatus = "loading" | "ready" | "denied" | "unavailable";

interface FreeCoords {
  lat: number;
  lng: number;
  accuracy: number;
}

interface CheckpointScanViewProps {
  user: SafeKurirUser;
  openShift: EnrichedAttendanceRecord | null;
  onBack: () => void;
  onGoClockIn: () => void;
  onCheckpointSaved?: () => Promise<void> | void;
  onSessionExpired: (message?: string) => void;
}

export function CheckpointScanView({
  user,
  openShift,
  onBack,
  onGoClockIn,
  onCheckpointSaved,
  onSessionExpired,
}: CheckpointScanViewProps) {
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("loading");
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [coords, setCoords] = useState<FreeCoords | null>(null);
  const [lastGpsUpdateAt, setLastGpsUpdateAt] = useState<string | null>(null);

  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [locationLabel, setLocationLabel] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [recentLogs, setRecentLogs] = useState<CheckpointLogRecord[]>([]);

  const watchIdRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    let active = true;
    kurirApi
      .checkpointLogs(openShift ? { attendanceId: openShift.id } : {})
      .then((res) => {
        if (active) setRecentLogs(res.records ?? []);
      })
      .catch(() => {
        // Abaikan error sementara saat muat awal
      });
    return () => {
      active = false;
    };
  }, [user.id, openShift]);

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
          setGpsStatus("unavailable");
          setGpsMessage("Perangkat/browser tidak mendukung geolokasi GPS.");
        });
        return;
      }

      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          if (requestSeqRef.current !== seq) return;
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
          const accuracy = Math.max(0, Math.round(pos.coords.accuracy || 10));
          setCoords({ lat, lng, accuracy });
          setLastGpsUpdateAt(new Date().toISOString());
          setGpsStatus("ready");
          setGpsMessage(null);
        },
        (geoErr) => {
          if (requestSeqRef.current !== seq) return;
          setCoords(null);
          if (geoErr && geoErr.code === 1) {
            setGpsStatus("denied");
            setGpsMessage(
              "Izin akses GPS ditolak. Aktifkan lokasi di pengaturan browser lalu tekan muat ulang.",
            );
          } else {
            setGpsStatus("unavailable");
            setGpsMessage(
              "Sinyal GPS belum tersedia. Pastikan layanan lokasi perangkat aktif.",
            );
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
      );
    },
    [stopGpsWatch],
  );

  const handleRefreshGps = useCallback(() => {
    const seq = ++requestSeqRef.current;
    setGpsStatus("loading");
    setGpsMessage(null);
    startGpsWatch(seq);
  }, [startGpsWatch]);

  useEffect(() => {
    if (!openShift) return;
    const seq = ++requestSeqRef.current;
    startGpsWatch(seq);
    const seqRef = requestSeqRef;
    return () => {
      seqRef.current += 1;
      stopGpsWatch();
    };
  }, [openShift, startGpsWatch, stopGpsWatch]);

  async function handleSubmit() {
    if (!openShift) {
      setSubmitError(
        "Anda harus melakukan Clock-In terlebih dahulu sebelum merekam Checkpoint.",
      );
      return;
    }
    if (!coords) {
      setSubmitError("Lokasi GPS belum terdeteksi. Silakan muat ulang GPS.");
      return;
    }
    if (!photoDataUrl) {
      setSubmitError("Ambil foto lokasi checkpoint terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);
    try {
      const res = await kurirApi.createCheckpointScan({
        photoDataUrl,
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        locationLabel: locationLabel.trim() || null,
        note: note.trim() || null,
      });
      setRecentLogs((prev) => [res.record, ...prev]);
      setPhotoDataUrl(null);
      setLocationLabel("");
      setNote("");
      const segDist = formatDistanceMeters(
        res.record.distanceFromPrevMeters ?? 0,
      );
      const totalDist = formatDistanceMeters(
        res.record.cumulativeDistanceMeters ?? 0,
      );
      setSubmitSuccess(
        `Checkpoint #${res.record.sequence ?? recentLogs.length + 1} "${res.record.locationLabel}" tersimpan (+${segDist}, total ${totalDist}).`,
      );
      await onCheckpointSaved?.();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onSessionExpired(err instanceof Error ? err.message : undefined);
        return;
      }
      setSubmitError(
        err instanceof Error ? err.message : "Gagal menyimpan checkpoint.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit =
    Boolean(openShift) &&
    !submitting &&
    gpsStatus === "ready" &&
    Boolean(coords) &&
    Boolean(photoDataUrl);

  return (
    <div
      className="flex flex-col w-full pb-8"
      data-testid="checkpoint-scan-view"
    >
      {/* Full-Width Teal Hero Band */}
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white safe-top pb-10 rounded-b-[28px] shadow-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 w-40 h-40 rounded-full bg-teal-300/15 blur-2xl"
        />
        <div className="relative z-10 px-4 flex items-center justify-between gap-3">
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
                Pencatatan Rute &amp; Jarak Tempuh
              </p>
              <h2 className="font-headline font-bold text-lg text-white truncate">
                Checkpoint Rute
              </h2>
            </div>
          </div>

          {openShift && (
            <button
              type="button"
              onClick={handleRefreshGps}
              disabled={gpsStatus === "loading"}
              aria-label="Muat Ulang Lokasi GPS"
              className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center transition-colors disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${gpsStatus === "loading" ? "animate-spin" : ""}`}
              />
            </button>
          )}
        </div>
      </section>

      <div className="w-full px-4 -mt-5 relative z-20 space-y-4">
        {/* Gate: Wajib Clock-In Terlebih Dahulu */}
        {!openShift ? (
          <section
            data-testid="checkpoint-clockin-required"
            className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-amber-200 text-center space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-headline font-bold text-sm text-on-surface">
                Clock-In Diperlukan Sebelum Checkpoint
              </h3>
              <p className="text-xs text-secondary leading-relaxed">
                Agar jarak tempuh berantai (Clock-In → Checkpoint → Clock-Out)
                terekam akurat, silakan lakukan Clock-In terlebih dahulu.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoClockIn}
              data-testid="checkpoint-go-clockin-btn"
              className="w-full min-h-11 rounded-2xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm inline-flex items-center justify-center gap-2 shadow-xs"
            >
              <LogIn className="w-4 h-4" />
              <span>Clock-In Sekarang</span>
            </button>
          </section>
        ) : (
          <>
            {/* Active Shift Route Chain Banner */}
            <section className="bg-surface-container-lowest rounded-2xl px-4 py-3 shadow-xs border border-primary/20 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase text-secondary">
                  Shift Aktif · Masuk {formatTimeWib(openShift.clockInAt)}
                </p>
                <p className="text-xs font-headline font-bold text-on-surface truncate">
                  {openShift.checkpointCount ?? recentLogs.length} Checkpoint
                  tercatat
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] font-medium text-secondary">
                  Jarak Kumulatif
                </p>
                <p className="font-mono text-sm font-bold text-primary">
                  {formatDistanceMeters(openShift.totalDistanceMeters ?? 0)}
                </p>
              </div>
            </section>

            {/* Realtime Geo-Tagging Map Card */}
            <section
              data-testid="checkpoint-gps-section"
              data-gps-status={gpsStatus}
              className="space-y-2"
            >
              <div className="relative w-full h-52 rounded-2xl overflow-hidden border border-primary/35 bg-slate-100 shadow-sm">
                <RealtimeGeoMap
                  lat={coords?.lat ?? null}
                  lng={coords?.lng ?? null}
                  accuracy={coords?.accuracy ?? null}
                  status={
                    gpsStatus === "ready"
                      ? "valid"
                      : gpsStatus === "loading"
                        ? "loading"
                        : "location_unavailable"
                  }
                  workLocation={null}
                  checkpoints={[]}
                  className="w-full h-52"
                />

                <div className="absolute top-2.5 left-2.5 right-2.5 z-20 rounded-xl bg-white/95 backdrop-blur-sm border border-primary/30 px-3 py-2 shadow-sm flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-4 h-4 text-primary-container shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-on-surface leading-tight truncate font-mono text-[11px]">
                        {gpsStatus === "ready" && coords
                          ? formatCoordPair(coords.lat, coords.lng, 6)
                          : gpsStatus === "loading"
                            ? "Mendeteksi lokasi GPS..."
                            : "GPS belum tersedia"}
                      </p>
                      <p className="text-[10px] text-secondary truncate">
                        Jarak otomatis dihitung dari titik sebelumnya
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {gpsStatus === "ready" && (
                      <span
                        title={
                          lastGpsUpdateAt
                            ? `Diperbarui ${formatTimeWib(lastGpsUpdateAt)}`
                            : "Pelacakan aktif"
                        }
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[9px] font-bold text-emerald-700"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        LIVE
                      </span>
                    )}
                    {coords && (
                      <span className="text-[10px] font-mono text-secondary">
                        ±{coords.accuracy}m
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {gpsMessage && (
                <div
                  role="alert"
                  className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>{gpsMessage}</span>
                </div>
              )}
            </section>

            {/* Unified Photo Capture Card (Default Rear Camera) */}
            <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-sm border border-surface-variant/60 space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-primary-fixed/80 text-primary flex items-center justify-center shrink-0">
                  <MapPinCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-headline font-bold text-on-surface">
                    Foto Bukti Checkpoint
                  </h3>
                  <p className="text-[11px] text-secondary">
                    Modul kamera seragam (default kamera belakang)
                  </p>
                </div>
              </div>

              <PhotoCaptureCard
                mode="checkpoint"
                photoDataUrl={photoDataUrl}
                onCapture={setPhotoDataUrl}
                fileInputTestId="checkpoint-file-input"
                captureButtonTestId="capture-checkpoint-btn"
              />

              {/* Label & Note */}
              <div className="space-y-2.5 pt-1">
                <div className="space-y-1">
                  <label
                    htmlFor="checkpoint-label"
                    className="text-xs font-semibold text-on-surface-variant"
                  >
                    Nama Titik / Lokasi Pengantaran (opsional)
                  </label>
                  <input
                    id="checkpoint-label"
                    type="text"
                    maxLength={120}
                    value={locationLabel}
                    onChange={(e) => setLocationLabel(e.target.value)}
                    placeholder="Contoh: PT Maju Jaya, Drop Point Sudirman, dll."
                    className="w-full h-11 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="checkpoint-note"
                    className="text-xs font-semibold text-on-surface-variant"
                  >
                    Catatan Lapangan (opsional)
                  </label>
                  <textarea
                    id="checkpoint-note"
                    rows={2}
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Tambahkan keterangan penerima atau paket..."
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary-container/30 resize-none"
                  />
                </div>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700"
                >
                  {submitError}
                </div>
              )}

              {submitSuccess && (
                <div
                  role="status"
                  data-testid="checkpoint-save-success"
                  className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-800 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span>{submitSuccess}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canSubmit}
                data-testid="submit-checkpoint-btn"
                className="w-full min-h-12 rounded-2xl bg-gradient-to-r from-teal-900 via-primary-container to-teal-700 hover:brightness-105 text-white font-headline font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menghitung Jarak &amp; Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <MapPinCheck className="w-4 h-4" />
                    <span>Simpan Checkpoint</span>
                  </>
                )}
              </button>
            </section>
          </>
        )}

        {/* Recent Checkpoint Scans */}
        <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-xs border border-surface-variant/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-headline font-bold text-on-surface">
              Riwayat Checkpoint {openShift ? "Shift Ini" : "Terkini"}
            </h3>
            <span className="text-[11px] font-medium text-secondary">
              {recentLogs.length} tercatat
            </span>
          </div>

          {recentLogs.length === 0 ? (
            <p className="text-xs text-secondary py-5 text-center">
              Belum ada checkpoint tercatat.
            </p>
          ) : (
            <div className="divide-y divide-surface-variant/60">
              {recentLogs.slice(0, 12).map((log) => (
                <div key={log.id} className="py-2.5 flex items-start gap-3">
                  {log.photoDataUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={log.photoDataUrl}
                      alt={log.locationLabel}
                      className="w-14 h-14 rounded-xl object-cover border border-surface-variant shrink-0 bg-slate-100"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-surface-container-low border border-surface-variant flex items-center justify-center text-secondary shrink-0">
                      <MapPinCheck className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-on-surface truncate">
                        {log.sequence ? `#${log.sequence} · ` : ""}
                        {log.locationLabel}
                      </p>
                      <span className="text-[10px] font-mono text-secondary shrink-0">
                        {formatTimeWib(log.waktu)}
                      </span>
                    </div>
                    <p className="text-[10px] text-secondary">
                      {formatDateId(log.date)} · Akurasi ±{log.accuracy ?? 0}m
                    </p>
                    {typeof log.distanceFromPrevMeters === "number" && (
                      <p className="text-[10px] font-semibold text-primary flex items-center gap-1">
                        <Route className="w-3 h-3 shrink-0" />
                        <span>
                          +{formatDistanceMeters(log.distanceFromPrevMeters)}{" "}
                          (Total:{" "}
                          {formatDistanceMeters(
                            log.cumulativeDistanceMeters ?? 0,
                          )}
                          ) ·{" "}
                          {log.distanceMethod === "road"
                            ? "Rute Jalan"
                            : "GPS"}
                        </span>
                      </p>
                    )}
                    <a
                      href={`https://www.google.com/maps?q=${log.lat},${log.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="compact-chip inline-flex items-center gap-1 text-[10px] font-mono text-primary hover:underline"
                    >
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span>{formatCoordPair(log.lat, log.lng)}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                    {log.note && (
                      <p className="text-[11px] text-on-surface-variant line-clamp-2">
                        {log.note}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
