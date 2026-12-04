"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
  Loader2,
  LogIn,
  MapPin,
  MapPinCheck,
  RefreshCw,
  Route,
  Trash2,
} from "lucide-react";
import { MobileBottomSheet } from "@/components/kurir/MobileBottomSheet";
import { PhotoCaptureCard } from "@/components/kurir/PhotoCaptureCard";
import { PhotoPreviewModal } from "@/components/kurir/PhotoPreviewModal";
import type { GeoMapTarget } from "@/components/kurir/RealtimeGeoMap";
import { formatCoordPair, formatDistanceMeters } from "@/lib/geo-distance";
import {
  formatDateId,
  formatTimeWib,
  getTodayYmdClient,
  isUnauthorizedError,
  kurirApi,
} from "@/lib/kurir-client-api";
import { verifyCheckpointAreaLocation } from "@/lib/location-verification";
import { useGpsWatch } from "@/lib/use-gps-watch";
import type { CourierCheckpoint } from "@/types/courier-settings";
import type {
  CheckpointLogRecord,
  EnrichedAttendanceRecord,
  SafeKurirUser,
} from "@/types/kurir";
import type { MyScheduleOverviewResponse } from "@/types/schedule";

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

interface CheckpointScanViewProps {
  user: SafeKurirUser;
  openShift: EnrichedAttendanceRecord | null;
  mySchedule?: MyScheduleOverviewResponse | null;
  onBack: () => void;
  onGoClockIn: () => void;
  onCheckpointSaved?: () => Promise<void> | void;
  onCheckpointDeleted?: (
    updatedShift: EnrichedAttendanceRecord | null,
  ) => Promise<void> | void;
  onSessionExpired: (message?: string) => void;
}

export function CheckpointScanView({
  user,
  openShift,
  mySchedule,
  onBack,
  onGoClockIn,
  onCheckpointSaved,
  onCheckpointDeleted,
  onSessionExpired,
}: CheckpointScanViewProps) {
  const {
    status: gpsStatus,
    message: gpsMessage,
    coords,
    lastUpdatedAt: lastGpsUpdateAt,
    refresh: handleRefreshGps,
  } = useGpsWatch({
    enabled: Boolean(openShift),
    enableLowAccuracyFallback: true,
    deniedMessage:
      "Izin akses GPS ditolak. Aktifkan lokasi di pengaturan browser lalu tekan muat ulang.",
    unavailableMessage:
      "Sinyal GPS belum tersedia. Pastikan layanan lokasi perangkat aktif.",
    unsupportedMessage: "Perangkat/browser tidak mendukung geolokasi GPS.",
  });

  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [locationLabel, setLocationLabel] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"record" | "history">("record");
  const [isPhotoFormOpen, setIsPhotoFormOpen] = useState(false);
  const [recentLogs, setRecentLogs] = useState<CheckpointLogRecord[]>([]);
  const [historyMode, setHistoryMode] = useState<"active" | "range">(() =>
    openShift ? "active" : "range",
  );
  const [historyStartDate, setHistoryStartDate] = useState<string>(() =>
    getTodayYmdClient(),
  );
  const [historyEndDate, setHistoryEndDate] = useState<string>(() =>
    getTodayYmdClient(),
  );
  const [historyLoadedKey, setHistoryLoadedKey] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CheckpointLogRecord | null>(
    null,
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState<string | null>(null);
  const [historyPhotoPreview, setHistoryPhotoPreview] = useState<{
    src: string;
    title: string;
    subtitle: string;
  } | null>(null);

  const effectiveHistoryMode = openShift ? historyMode : "range";
  const historyRequestKey =
    effectiveHistoryMode === "active" && openShift
      ? `${user.id}:active:${openShift.id}`
      : `${user.id}:range:${historyStartDate}:${historyEndDate}`;
  const historyLoading = historyLoadedKey !== historyRequestKey;

  const buildHistoryParams = useCallback(() => {
    if (effectiveHistoryMode === "active" && openShift) {
      return { attendanceId: openShift.id };
    }
    return {
      startDate: historyStartDate || undefined,
      endDate: historyEndDate || undefined,
    };
  }, [effectiveHistoryMode, openShift, historyStartDate, historyEndDate]);

  const refreshCheckpointLogs = useCallback(async () => {
    const res = await kurirApi.checkpointLogs(buildHistoryParams());
    setRecentLogs(res.records ?? []);
  }, [buildHistoryParams]);

  useEffect(() => {
    let active = true;
    kurirApi
      .checkpointLogs(buildHistoryParams())
      .then((res) => {
        if (!active) return;
        setRecentLogs(res.records ?? []);
        setHistoryError(null);
        setHistoryLoadedKey(historyRequestKey);
      })
      .catch((err) => {
        if (!active) return;
        setHistoryError(
          err instanceof Error
            ? err.message
            : "Gagal memuat riwayat checkpoint.",
        );
        setHistoryLoadedKey(historyRequestKey);
      });
    return () => {
      active = false;
    };
  }, [historyRequestKey, buildHistoryParams]);

  const assignedAreaProfiles = useMemo(
    () => mySchedule?.checkpointAreaProfiles ?? [],
    [mySchedule?.checkpointAreaProfiles],
  );
  const areaCheck = useMemo(() => {
    if (!coords) return null;
    return verifyCheckpointAreaLocation({
      lat: coords.lat,
      lng: coords.lng,
      accuracy: coords.accuracy,
      areaProfiles: assignedAreaProfiles,
    });
  }, [coords, assignedAreaProfiles]);

  const areaMapCheckpoints = useMemo<CourierCheckpoint[]>(
    () =>
      assignedAreaProfiles
        .filter(
          (p) =>
            !p.isAllArea &&
            typeof p.lat === "number" &&
            typeof p.lng === "number" &&
            typeof p.radiusMeters === "number",
        )
        .map((p) => ({
          id: p.id,
          name: p.name,
          lat: p.lat!,
          lng: p.lng!,
          radiusMeters: p.radiusMeters!,
          purpose: "both",
          active: true,
        })),
    [assignedAreaProfiles],
  );

  const areaNearestTarget = useMemo<GeoMapTarget | null>(() => {
    if (assignedAreaProfiles.some((p) => p.isAllArea)) return null;
    if (areaCheck?.matchedProfileId) {
      const matched = areaMapCheckpoints.find(
        (cp) => cp.id === areaCheck.matchedProfileId,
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
    const first = areaMapCheckpoints[0];
    return first
      ? {
          lat: first.lat,
          lng: first.lng,
          name: first.name,
          radiusMeters: first.radiusMeters,
        }
      : null;
  }, [assignedAreaProfiles, areaCheck, areaMapCheckpoints]);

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
    if (areaCheck && !areaCheck.allowed) {
      setSubmitError(areaCheck.reason);
      return;
    }
    if (!photoDataUrl) {
      setSubmitError("Ambil foto lokasi checkpoint terlebih dahulu.");
      return;
    }
    const trimmedLocationLabel = locationLabel.trim();
    if (!trimmedLocationLabel) {
      setSubmitError("Lokasi Checkpoint wajib diisi.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);
    setDeleteSuccess(null);
    try {
      const res = await kurirApi.createCheckpointScan({
        photoDataUrl,
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        locationLabel: trimmedLocationLabel,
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

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    setDeleteError(null);
    setDeleteSuccess(null);
    try {
      const res = await kurirApi.deleteCheckpointScan(deleteTarget.id);
      const removedLabel = deleteTarget.locationLabel;
      setDeleteTarget(null);
      await refreshCheckpointLogs();
      await onCheckpointDeleted?.(res.updatedShift ?? null);
      setDeleteSuccess(`Checkpoint "${removedLabel}" berhasil dihapus.`);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        setDeleteTarget(null);
        onSessionExpired(err instanceof Error ? err.message : undefined);
        return;
      }
      setDeleteError(
        err instanceof Error ? err.message : "Gagal menghapus checkpoint.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  const trimmedLocationLabel = locationLabel.trim();
  const isLocationMissingAfterPhoto =
    Boolean(photoDataUrl) && trimmedLocationLabel.length === 0;
  const isAreaAllowed =
    gpsStatus === "ready" && coords !== null && (areaCheck?.allowed ?? true);
  const canSubmit =
    Boolean(openShift) &&
    !submitting &&
    isAreaAllowed &&
    Boolean(photoDataUrl) &&
    trimmedLocationLabel.length > 0;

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
                Checkpoint Tracker
              </p>
              <h2 className="font-headline font-bold text-lg text-white truncate">
                Checkpoint Rute
              </h2>
            </div>
          </div>

          {openShift && activeTab === "record" && (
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
        {/* Segmented Navigation: Rekam vs Riwayat Checkpoint */}
        <div
          role="tablist"
          aria-label="Menu Halaman Checkpoint"
          className="grid grid-cols-2 gap-1.5 rounded-2xl bg-surface-container-lowest p-1.5 shadow-sm border border-surface-variant/60"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "record"}
            onClick={() => setActiveTab("record")}
            data-testid="checkpoint-tab-record"
            className={`min-h-10 rounded-xl px-3 text-xs font-headline font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === "record"
                ? "bg-primary-container text-white shadow-xs"
                : "text-secondary hover:text-on-surface hover:bg-surface-container-low"
            }`}
          >
            <MapPinCheck className="w-4 h-4 shrink-0" />
            <span>Rekam Checkpoint</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "history"}
            onClick={() => setActiveTab("history")}
            data-testid="checkpoint-tab-history"
            className={`min-h-10 rounded-xl px-3 text-xs font-headline font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === "history"
                ? "bg-primary-container text-white shadow-xs"
                : "text-secondary hover:text-on-surface hover:bg-surface-container-low"
            }`}
          >
            <History className="w-4 h-4 shrink-0" />
            <span>Riwayat Checkpoint</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                activeTab === "history"
                  ? "bg-white/20 text-white"
                  : "bg-surface-container-low text-secondary"
              }`}
            >
              {recentLogs.length}
            </span>
          </button>
        </div>

        {activeTab === "record" ? (
          !openShift ? (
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
                      gpsStatus !== "ready"
                        ? gpsStatus === "loading"
                          ? "loading"
                          : "location_unavailable"
                        : (areaCheck?.status ?? "valid")
                    }
                    workLocation={null}
                    checkpoints={areaMapCheckpoints}
                    nearestTarget={areaNearestTarget}
                    className="w-full h-52"
                  />

                  <div className="absolute top-2.5 left-2.5 right-2.5 z-20 rounded-xl bg-white/95 backdrop-blur-sm border border-primary/30 px-3 py-2 shadow-sm flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin
                        className={`w-4 h-4 shrink-0 ${
                          areaCheck && !areaCheck.allowed
                            ? "text-red-600"
                            : "text-primary-container"
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-on-surface leading-tight truncate font-mono text-[11px]">
                          {gpsStatus === "ready" && coords
                            ? formatCoordPair(coords.lat, coords.lng, 6)
                            : gpsStatus === "loading"
                              ? "Mendeteksi lokasi GPS..."
                              : "GPS belum tersedia"}
                        </p>
                        <p
                          className={`text-[10px] truncate ${
                            areaCheck && !areaCheck.allowed
                              ? "text-red-700 font-semibold"
                              : "text-secondary"
                          }`}
                        >
                          {assignedAreaProfiles.length > 0 && areaCheck
                            ? areaCheck.reason
                            : "Jarak otomatis dihitung dari titik sebelumnya"}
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
                {gpsStatus === "ready" && areaCheck && !areaCheck.allowed && (
                  <div
                    role="alert"
                    data-testid="checkpoint-area-blocked-alert"
                    className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800 flex items-start gap-2 font-medium"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{areaCheck.reason}</span>
                  </div>
                )}
              </section>

              {/* Inline Collapsible Photo Capture Card (Default Closed) */}
              <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-sm border border-surface-variant/60 space-y-3">
                <button
                  type="button"
                  aria-expanded={isPhotoFormOpen}
                  aria-controls="checkpoint-photo-panel"
                  onClick={() => setIsPhotoFormOpen((prev) => !prev)}
                  data-testid="toggle-checkpoint-photo-btn"
                  className="w-full flex items-center justify-between gap-3 text-left min-h-11"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-primary-fixed/80 text-primary flex items-center justify-center shrink-0">
                      <MapPinCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-headline font-bold text-on-surface">
                        Foto Bukti Checkpoint
                      </h3>
                      <p className="text-[11px] text-secondary truncate">
                        {isPhotoFormOpen
                          ? "Ketuk untuk menyembunyikan form foto"
                          : "Ketuk untuk membuka kamera & catat lokasi"}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-surface-container-low text-[11px] font-semibold text-primary shrink-0">
                    <span>{isPhotoFormOpen ? "Tutup" : "Buka"}</span>
                    {isPhotoFormOpen ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {isPhotoFormOpen && (
                  <div
                    id="checkpoint-photo-panel"
                    className="pt-3 border-t border-surface-variant/50 space-y-3"
                  >
                    <PhotoCaptureCard
                      mode="checkpoint"
                      photoDataUrl={photoDataUrl}
                      onCapture={setPhotoDataUrl}
                      fileInputTestId="checkpoint-file-input"
                      captureButtonTestId="capture-checkpoint-btn"
                    />

                    <div className="space-y-2.5 pt-1">
                      <div className="space-y-1">
                        <label
                          htmlFor="checkpoint-label"
                          className="text-xs font-semibold text-on-surface-variant"
                        >
                          Lokasi Checkpoint{" "}
                          <span className="text-red-600" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <input
                          id="checkpoint-label"
                          name="locationLabel"
                          type="text"
                          required
                          maxLength={120}
                          value={locationLabel}
                          onChange={(e) => setLocationLabel(e.target.value)}
                          aria-invalid={
                            isLocationMissingAfterPhoto ? "true" : "false"
                          }
                          aria-describedby={
                            isLocationMissingAfterPhoto
                              ? "checkpoint-label-hint"
                              : undefined
                          }
                          placeholder="Contoh: PT Maju Jaya, Drop Point Sudirman, dll."
                          className={`w-full h-11 px-3 rounded-xl bg-surface-container-low border text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 ${
                            isLocationMissingAfterPhoto
                              ? "border-amber-400 focus:ring-amber-500/30"
                              : "border-surface-variant focus:ring-primary-container/30"
                          }`}
                        />
                        {isLocationMissingAfterPhoto && (
                          <p
                            id="checkpoint-label-hint"
                            className="text-[11px] font-medium text-amber-700"
                          >
                            Wajib diisi sebelum menyimpan checkpoint.
                          </p>
                        )}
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
                  </div>
                )}
              </section>
            </>
          )
        ) : (
          <section
            data-testid="checkpoint-history-section"
            className="bg-surface-container-lowest rounded-3xl p-4 shadow-xs border border-surface-variant/50 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-headline font-bold text-on-surface">
                Riwayat Checkpoint
              </h3>
              <span className="text-[11px] font-medium text-secondary">
                {historyLoading ? "Memuat..." : `${recentLogs.length} tercatat`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {openShift && (
                <button
                  type="button"
                  onClick={() => setHistoryMode("active")}
                  data-testid="checkpoint-scope-active"
                  className={`compact-chip px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                    effectiveHistoryMode === "active"
                      ? "bg-primary-container text-white shadow-xs"
                      : "bg-surface-container-low text-secondary hover:text-on-surface"
                  }`}
                >
                  Shift Aktif
                </button>
              )}
              <button
                type="button"
                onClick={() => setHistoryMode("range")}
                data-testid="checkpoint-scope-range"
                className={`compact-chip inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  effectiveHistoryMode === "range"
                    ? "bg-primary-container text-white shadow-xs"
                    : "bg-surface-container-low text-secondary hover:text-on-surface"
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Pilih Rentang Tanggal</span>
              </button>
            </div>

            {effectiveHistoryMode === "range" && (
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-surface-container-low p-3 border border-surface-variant/50">
                <div className="space-y-1">
                  <label
                    htmlFor="checkpoint-history-start"
                    className="block text-[10px] font-semibold uppercase tracking-wide text-secondary"
                  >
                    Dari Tanggal
                  </label>
                  <input
                    id="checkpoint-history-start"
                    type="date"
                    value={historyStartDate}
                    max={historyEndDate || undefined}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setHistoryStartDate(nextStart);
                      if (historyEndDate && nextStart > historyEndDate) {
                        setHistoryEndDate(nextStart);
                      }
                    }}
                    className="w-full h-10 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="checkpoint-history-end"
                    className="block text-[10px] font-semibold uppercase tracking-wide text-secondary"
                  >
                    Sampai Tanggal
                  </label>
                  <input
                    id="checkpoint-history-end"
                    type="date"
                    value={historyEndDate}
                    min={historyStartDate || undefined}
                    onChange={(e) => {
                      const nextEnd = e.target.value;
                      setHistoryEndDate(nextEnd);
                      if (historyStartDate && nextEnd < historyStartDate) {
                        setHistoryStartDate(nextEnd);
                      }
                    }}
                    className="w-full h-10 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                  />
                </div>
              </div>
            )}

            {historyError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-800"
              >
                {historyError}
              </div>
            )}

            {deleteSuccess && (
              <div
                role="status"
                data-testid="checkpoint-delete-success"
                className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-800 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{deleteSuccess}</span>
              </div>
            )}

            {recentLogs.length === 0 ? (
              <p className="text-xs text-secondary py-5 text-center">
                Belum ada checkpoint tercatat pada filter ini.
              </p>
            ) : (
              <div className="divide-y divide-surface-variant/60">
                {recentLogs.slice(0, 50).map((log) => (
                  <div
                    key={log.id}
                    data-testid={`checkpoint-log-item-${log.id}`}
                    className="py-2.5 flex items-start gap-3"
                  >
                    {log.photoDataUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setHistoryPhotoPreview({
                            src: log.photoDataUrl!,
                            title: `Foto Checkpoint ${log.sequence ? `#${log.sequence} ` : ""}${log.locationLabel}`,
                            subtitle: `${formatDateId(log.date)} · ${formatTimeWib(log.waktu)}`,
                          })
                        }
                        aria-label={`Perbesar foto ${log.locationLabel}`}
                        className="w-14 h-14 rounded-xl overflow-hidden border border-surface-variant hover:border-primary/60 shrink-0 bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={log.photoDataUrl}
                          alt={log.locationLabel}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-surface-container-low border border-surface-variant flex items-center justify-center text-secondary shrink-0">
                        <MapPinCheck className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-on-surface truncate">
                            {log.sequence ? `#${log.sequence} · ` : ""}
                            {log.locationLabel}
                          </p>
                          <p className="text-[10px] text-secondary">
                            {formatDateId(log.date)} ·{" "}
                            <span className="font-mono">
                              {formatTimeWib(log.waktu)}
                            </span>{" "}
                            · Akurasi ±{log.accuracy ?? 0}m
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(log);
                          }}
                          disabled={deletingId === log.id}
                          aria-label={`Hapus checkpoint ${log.locationLabel}`}
                          data-testid={`delete-checkpoint-btn-${log.id}`}
                          className="w-10 h-10 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-rose-700 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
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
        )}
      </div>

      {deleteTarget && (
        <MobileBottomSheet
          open={Boolean(deleteTarget)}
          title="Hapus Checkpoint?"
          subtitle={`${deleteTarget.sequence ? `#${deleteTarget.sequence} · ` : ""}${deleteTarget.locationLabel}`}
          eyebrow="Konfirmasi Penghapusan"
          dismissible={!deletingId}
          testId="delete-checkpoint-sheet"
          onClose={() => {
            if (!deletingId) {
              setDeleteError(null);
              setDeleteTarget(null);
            }
          }}
          footer={
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteTarget(null);
                }}
                disabled={Boolean(deletingId)}
                data-testid="cancel-delete-checkpoint-btn"
                className="min-h-11 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={Boolean(deletingId)}
                data-testid="confirm-delete-checkpoint-btn"
                className="min-h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {deletingId ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Ya, Hapus</span>
                  </>
                )}
              </button>
            </div>
          }
        >
          <div className="space-y-2.5 text-xs text-secondary">
            <p className="leading-relaxed">
              Checkpoint pada{" "}
              <strong className="text-on-surface">
                {formatDateId(deleteTarget.date)} pukul{" "}
                {formatTimeWib(deleteTarget.waktu)}
              </strong>{" "}
              akan dihapus permanen. Urutan dan total jarak tempuh rute shift
              terkait akan dihitung ulang secara otomatis.
            </p>
            {deleteError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-800 flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{deleteError}</span>
              </div>
            )}
          </div>
        </MobileBottomSheet>
      )}

      <PhotoPreviewModal
        open={Boolean(historyPhotoPreview)}
        src={historyPhotoPreview?.src ?? null}
        title={historyPhotoPreview?.title ?? "Foto Checkpoint"}
        subtitle={historyPhotoPreview?.subtitle ?? null}
        onClose={() => setHistoryPhotoPreview(null)}
      />
    </div>
  );
}
