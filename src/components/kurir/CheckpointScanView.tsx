"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Loader2,
  MapPin,
  MapPinCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  formatDateId,
  formatTimeWib,
  isUnauthorizedError,
  kurirApi,
} from "@/lib/kurir-client-api";
import type { CheckpointLogRecord, SafeKurirUser } from "@/types/kurir";

const RealtimeGeoMap = dynamic(
  () => import("@/components/kurir/RealtimeGeoMap"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-56 bg-slate-100 animate-pulse flex items-center justify-center text-xs text-secondary">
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
  onBack: () => void;
  onSessionExpired: (message?: string) => void;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function buildFallbackCheckpointSvg(
  courierName: string,
  coords: FreeCoords | null,
): string {
  const nowStr = new Date().toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const safeName = escapeXml(courierName);
  const coordStr = coords
    ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
    : "GPS Aktif";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320"><rect width="480" height="320" fill="#0F172A"/><rect x="20" y="20" width="440" height="280" rx="18" fill="#1E293B" stroke="#0F766E" stroke-width="2"/><rect x="36" y="36" width="160" height="30" rx="8" fill="#0F766E"/><text x="48" y="55" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-size="13" font-weight="700">SCAN CHECKPOINT</text><text x="48" y="138" fill="#F8FAFC" font-family="Inter,Arial,sans-serif" font-size="19" font-weight="700">${safeName}</text><text x="48" y="168" fill="#5EEAD4" font-family="monospace" font-size="13">${escapeXml(coordStr)}</text><rect x="36" y="242" width="408" height="40" rx="10" fill="#0F172A"/><text x="48" y="266" fill="#CBD5E1" font-family="monospace" font-size="12">Foto Checkpoint • ${escapeXml(nowStr)} WIB</text></svg>`;
  return `data:image/svg+xml;base64,${toBase64Utf8(svg)}`;
}

function compressFileToJpeg(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file foto."));
    reader.onload = () => {
      const raw = typeof reader.result === "string" ? reader.result : "";
      if (!raw) {
        reject(new Error("File foto kosong."));
        return;
      }
      const img = new Image();
      img.onerror = () => {
        if (raw.length <= 500_000) resolve(raw);
        else reject(new Error("Format foto tidak didukung."));
      };
      img.onload = () => {
        try {
          const maxDim = 800;
          const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(raw);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        } catch {
          resolve(raw);
        }
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

export function CheckpointScanView({
  user,
  onBack,
  onSessionExpired,
}: CheckpointScanViewProps) {
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("loading");
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [coords, setCoords] = useState<FreeCoords | null>(null);
  const [lastGpsUpdateAt, setLastGpsUpdateAt] = useState<string | null>(null);

  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [cameraStatus, setCameraStatus] = useState<
    "initializing" | "ready" | "fallback"
  >("initializing");
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [locationLabel, setLocationLabel] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [recentLogs, setRecentLogs] = useState<CheckpointLogRecord[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);

  // Load recent checkpoint logs
  useEffect(() => {
    let active = true;
    kurirApi
      .checkpointLogs()
      .then((res) => {
        if (active) setRecentLogs(res.records ?? []);
      })
      .catch(() => {
        // Ignore transient list error on mount
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  // Continuous realtime GPS watch (geo-tagging bebas tanpa batas radius)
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
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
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
    const seq = ++requestSeqRef.current;
    startGpsWatch(seq);
    const seqRef = requestSeqRef;
    return () => {
      seqRef.current += 1;
      stopGpsWatch();
    };
  }, [startGpsWatch, stopGpsWatch]);

  // Rear camera (facingMode: "environment") — BUKAN selfie
  useEffect(() => {
    let active = true;
    async function startRearCamera() {
      if (photoDataUrl) return;
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        if (active) {
          setCameraStatus("fallback");
          setCameraError(
            "Kamera langsung tidak tersedia. Anda dapat mengambil foto dari perangkat atau kartu bukti cadangan.",
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 960 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraStatus("ready");
        setCameraError(null);
      } catch {
        if (active) {
          setCameraStatus("fallback");
          setCameraError(
            "Izin kamera belakang tidak tersedia. Gunakan tombol Ambil Foto Perangkat atau Bukti Cadangan.",
          );
        }
      }
    }

    void startRearCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [photoDataUrl]);

  function handleCaptureFromCamera() {
    if (cameraStatus === "ready" && videoRef.current) {
      const video = videoRef.current;
      const w = video.videoWidth || 640;
      const h = video.videoHeight || 480;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        // Rear camera: gambar asli tanpa mirror flip
        ctx.drawImage(video, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
        setPhotoDataUrl(dataUrl);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        return;
      }
    }
    setPhotoDataUrl(buildFallbackCheckpointSvg(user.name, coords));
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setSubmitError(null);
    try {
      const compressed = await compressFileToJpeg(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Gagal memproses foto.",
      );
    }
  }

  async function handleSubmit() {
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
      setSubmitSuccess(
        `Checkpoint "${res.record.locationLabel}" berhasil direkam pada ${formatTimeWib(res.record.waktu)}.`,
      );
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onSessionExpired(err instanceof Error ? err.message : undefined);
        return;
      }
      setSubmitError(
        err instanceof Error ? err.message : "Gagal menyimpan scan checkpoint.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit = !submitting && gpsStatus === "ready" && Boolean(coords) && Boolean(photoDataUrl);

  return (
    <div className="flex flex-col w-full pb-8" data-testid="checkpoint-scan-view">
      {/* Full-Width Teal Hero Band */}
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white pt-5 pb-10 rounded-b-[28px] shadow-md">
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
                Geo-Tagging Bebas
              </p>
              <h2 className="font-headline font-bold text-lg text-white truncate">
                Scan Checkpoint
              </h2>
            </div>
          </div>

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
        </div>
      </section>

      <div className="w-full px-4 -mt-5 relative z-20 space-y-4">
        {/* Realtime Free Geo-Tagging Map Card */}
        <section
          data-testid="checkpoint-gps-section"
          data-gps-status={gpsStatus}
          className="space-y-2"
        >
          <div className="relative w-full h-56 rounded-2xl overflow-hidden border border-primary/35 bg-slate-100 shadow-sm">
            <RealtimeGeoMap
              lat={coords?.lat ?? null}
              lng={coords?.lng ?? null}
              accuracy={coords?.accuracy ?? null}
              status={gpsStatus === "ready" ? "valid" : gpsStatus === "loading" ? "loading" : "location_unavailable"}
              workLocation={null}
              checkpoints={[]}
              className="w-full h-56"
            />

            {/* Floating Geo-Tag Overlay */}
            <div className="absolute top-2.5 left-2.5 right-2.5 z-20 rounded-xl bg-white/95 backdrop-blur-sm border border-primary/30 px-3 py-2 shadow-sm flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <MapPin className="w-4 h-4 text-primary-container shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface leading-tight truncate">
                    {gpsStatus === "ready" && coords
                      ? `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`
                      : gpsStatus === "loading"
                        ? "Mendeteksi lokasi GPS..."
                        : "GPS belum tersedia"}
                  </p>
                  <p className="text-[10px] text-secondary truncate">
                    Geo-tagging bebas aktif · tidak terikat radius hub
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

        {/* Rear Camera Capture Card (Bukan Selfie) */}
        <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-sm border border-surface-variant/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-primary-fixed/80 text-primary flex items-center justify-center">
                <MapPinCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-headline font-bold text-on-surface">
                  Foto Lokasi Checkpoint
                </h3>
                <p className="text-[11px] text-secondary">
                  Gunakan kamera belakang untuk memotret area/paket (bukan selfie)
                </p>
              </div>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={handleFileSelect}
            data-testid="checkpoint-file-input"
            className="hidden"
            aria-label="Ambil foto checkpoint dari kamera belakang"
          />

          <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-slate-900 border border-surface-variant">
            {photoDataUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoDataUrl}
                  alt="Pratinjau Foto Checkpoint"
                  data-testid="checkpoint-photo-preview"
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-emerald-600/90 text-white text-[10px] font-bold flex items-center gap-1 shadow-sm">
                  <CheckCircle2 className="w-3 h-3" />
                  Foto Siap Dikirim
                </div>
              </>
            ) : cameraStatus === "ready" ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {/* Scanner Corner Frame */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-6 border-2 border-teal-300/60 rounded-2xl"
                />
              </>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-5 text-center gap-2 text-slate-300">
                <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-teal-300">
                  <Camera className="w-6 h-6" />
                </div>
                <p className="text-xs font-semibold text-white">
                  {cameraStatus === "initializing"
                    ? "Membuka kamera belakang..."
                    : "Mode Kamera Perangkat / Cadangan"}
                </p>
                {cameraError && (
                  <p className="text-[11px] text-slate-400 max-w-xs">
                    {cameraError}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {photoDataUrl ? (
              <button
                type="button"
                onClick={() => setPhotoDataUrl(null)}
                className="flex-1 h-10 rounded-xl bg-surface-container-low hover:bg-surface-container border border-surface-variant text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Ambil Ulang Foto</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCaptureFromCamera}
                  data-testid="capture-checkpoint-btn"
                  className="flex-1 h-10 rounded-xl bg-primary-container hover:bg-primary text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                >
                  {cameraStatus === "ready" ? (
                    <>
                      <Camera className="w-4 h-4" />
                      <span>Jepret Foto</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Ambil Bukti Checkpoint</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-10 px-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-surface-variant text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ImagePlus className="w-4 h-4 text-primary" />
                  <span>Galeri / Kamera</span>
                </button>
              </>
            )}
          </div>

          {/* Label & Note */}
          <div className="space-y-2.5 pt-1">
            <div className="space-y-1">
              <label
                htmlFor="checkpoint-label"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Nama Titik / Lokasi Checkpoint (opsional)
              </label>
              <input
                id="checkpoint-label"
                type="text"
                maxLength={120}
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="Contoh: Drop Point Kemang, Gudang Transit, dll."
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary-container/30"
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
                placeholder="Tambahkan keterangan kondisi pengiriman atau titik singgah..."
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
            className="w-full h-12 rounded-2xl bg-gradient-to-r from-teal-900 via-primary-container to-teal-700 hover:brightness-105 text-white font-headline font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menyimpan Checkpoint...</span>
              </>
            ) : (
              <>
                <MapPinCheck className="w-4 h-4" />
                <span>Simpan Checkpoint</span>
              </>
            )}
          </button>
        </section>

        {/* Recent Checkpoint Scans */}
        <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-xs border border-surface-variant/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-headline font-bold text-on-surface">
              Riwayat Scan Checkpoint
            </h3>
            <span className="text-[11px] font-medium text-secondary">
              {recentLogs.length} tercatat
            </span>
          </div>

          {recentLogs.length === 0 ? (
            <p className="text-xs text-secondary py-5 text-center">
              Belum ada scan checkpoint. Ambil foto lokasi di atas untuk mencatat
              checkpoint pertama Anda.
            </p>
          ) : (
            <div className="divide-y divide-surface-variant/60">
              {recentLogs.slice(0, 10).map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex items-start gap-3"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={log.photoDataUrl}
                    alt={log.locationLabel}
                    className="w-14 h-14 rounded-xl object-cover border border-surface-variant shrink-0 bg-slate-100"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-on-surface truncate">
                        {log.locationLabel}
                      </p>
                      <span className="text-[10px] font-mono text-secondary shrink-0">
                        {formatTimeWib(log.waktu)}
                      </span>
                    </div>
                    <p className="text-[10px] text-secondary">
                      {formatDateId(log.date)} · Akurasi ±{log.accuracy}m
                    </p>
                    <a
                      href={`https://www.google.com/maps?q=${log.lat},${log.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-mono text-primary hover:underline"
                    >
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span>
                        {log.lat.toFixed(5)}, {log.lng.toFixed(5)}
                      </span>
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
