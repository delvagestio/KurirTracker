"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  MapPin,
  Route,
  Trash2,
} from "lucide-react";
import { LocationStatusBadge } from "@/components/kurir/LocationStatusBadge";
import { MobileBottomSheet } from "@/components/kurir/MobileBottomSheet";
import { PhotoPreviewModal } from "@/components/kurir/PhotoPreviewModal";
import {
  formatCoordPair,
  formatDistanceMeters,
  isActiveOpenShiftOnWibDate,
} from "@/lib/geo-distance";
import {
  formatDateId,
  formatTimeWib,
  getTodayYmdClient,
  kurirApi,
} from "@/lib/kurir-client-api";
import type { EnrichedAttendanceRecord, SafeKurirUser } from "@/types/kurir";

type SlaFilter = "all" | "on_time" | "late";

interface CourierAttendanceHistoryViewProps {
  user: SafeKurirUser;
  initialRecords?: EnrichedAttendanceRecord[];
  serverDate?: string;
  onBack: () => void;
  onCheckpointDeleted?: (
    updatedShift: EnrichedAttendanceRecord | null,
  ) => Promise<void> | void;
}

interface PendingLegDelete {
  checkpointLogId: string;
  label: string;
  sequence: number;
  shiftDate: string;
}

export function CourierAttendanceHistoryView({
  user,
  initialRecords = [],
  serverDate,
  onBack,
  onCheckpointDeleted,
}: CourierAttendanceHistoryViewProps) {
  const todayStr = serverDate || getTodayYmdClient();
  const [startDate, setStartDate] = useState<string>(todayStr);
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [slaFilter, setSlaFilter] = useState<SlaFilter>("all");
  const [records, setRecords] =
    useState<EnrichedAttendanceRecord[]>(initialRecords);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PendingLegDelete | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{
    src: string | null;
    title: string;
    subtitle: string;
  } | null>(null);

  const requestKey = `${user.id}:${startDate}:${endDate}:${refreshTick}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;

    kurirApi
      .attendance({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      })
      .then((res) => {
        if (!active) return;
        setRecords(res.records ?? []);
        setLoadError(null);
        setLoadedKey(requestKey);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Gagal memuat riwayat absensi dari server.",
        );
        setLoadedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [startDate, endDate, requestKey]);

  const dateScopedRecords = useMemo(
    () =>
      records.filter((r) => {
        if (startDate && r.date < startDate) return false;
        if (endDate && r.date > endDate) return false;
        return true;
      }),
    [records, startDate, endDate],
  );

  const filteredRecords = useMemo(() => {
    if (slaFilter === "all") return dateScopedRecords;
    return dateScopedRecords.filter((r) => r.slaStatus === slaFilter);
  }, [dateScopedRecords, slaFilter]);

  const counts = useMemo(
    () => ({
      all: dateScopedRecords.length,
      on_time: dateScopedRecords.filter((r) => r.slaStatus === "on_time")
        .length,
      late: dateScopedRecords.filter((r) => r.slaStatus === "late").length,
    }),
    [dateScopedRecords],
  );

  async function handleConfirmDeleteCheckpoint() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    setDeleteSuccess(null);
    try {
      const res = await kurirApi.deleteCheckpointScan(
        deleteTarget.checkpointLogId,
      );
      const removedLabel = deleteTarget.label;
      if (res.updatedShift) {
        setRecords((prev) =>
          prev.map((r) =>
            r.id === res.updatedShift!.id ? res.updatedShift! : r,
          ),
        );
      }
      setDeleteTarget(null);
      setRefreshTick((t) => t + 1);
      await onCheckpointDeleted?.(res.updatedShift ?? null);
      setDeleteSuccess(`Checkpoint "${removedLabel}" berhasil dihapus.`);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Gagal menghapus checkpoint.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="flex flex-col w-full pb-6"
      data-testid="courier-history-view"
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
                ATTENDANCE HISTORY
              </p>
              <h2 className="font-headline font-bold text-lg text-white truncate">
                Riwayat Absensi
              </h2>
            </div>
          </div>
        </div>
      </section>

      <div className="w-full px-4 -mt-5 relative z-20 space-y-4">
        {/* Filter Card */}
        <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-sm border border-surface-variant/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-on-surface">
              <CalendarDays className="w-4 h-4 text-primary" />
              <span>Rentang Tanggal</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setStartDate(todayStr);
                setEndDate(todayStr);
              }}
              data-testid="history-today-btn"
              className={`compact-chip px-3 py-1 rounded-xl text-[11px] font-semibold transition-colors ${
                startDate === todayStr && endDate === todayStr
                  ? "bg-primary-container text-white shadow-xs"
                  : "bg-surface-container-low text-secondary hover:text-on-surface"
              }`}
            >
              Hari Ini
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label
                htmlFor="history-start-date"
                className="block text-[10px] font-semibold uppercase tracking-wide text-secondary"
              >
                Dari
              </label>
              <input
                id="history-start-date"
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setStartDate(nextStart);
                  if (endDate && nextStart > endDate) {
                    setEndDate(nextStart);
                  }
                }}
                className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="history-end-date"
                className="block text-[10px] font-semibold uppercase tracking-wide text-secondary"
              >
                Sampai
              </label>
              <input
                id="history-end-date"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => {
                  const nextEnd = e.target.value;
                  setEndDate(nextEnd);
                  if (startDate && nextEnd < startDate) {
                    setStartDate(nextEnd);
                  }
                }}
                className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `Semua (${counts.all})` },
                { id: "on_time", label: `On-Time (${counts.on_time})` },
                { id: "late", label: `Terlambat (${counts.late})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSlaFilter(opt.id)}
                className={`compact-chip px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  slaFilter === opt.id
                    ? "bg-primary-fixed/80 text-on-primary-fixed-variant border-primary/30"
                    : "bg-surface-container-low text-secondary border-surface-variant/60 hover:text-on-surface"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {loadError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
          >
            {loadError}
          </div>
        )}

        {deleteSuccess && (
          <div
            role="status"
            data-testid="history-checkpoint-delete-success"
            className="px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{deleteSuccess}</span>
          </div>
        )}

        {/* Attendance List */}
        <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-xs border border-surface-variant/50 space-y-2">
          <div className="flex items-center justify-between gap-2 pb-1">
            <h3 className="text-sm font-headline font-bold text-on-surface">
              Daftar Kehadiran
            </h3>
            <span className="text-[11px] font-medium text-secondary">
              {loading ? "Memuat..." : `${filteredRecords.length} catatan`}
            </span>
          </div>

          {filteredRecords.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-xs font-semibold text-on-surface">
                {loading
                  ? "Memuat riwayat absensi..."
                  : "Belum ada catatan absensi pada filter ini"}
              </p>
              {!loading && (
                <p className="text-[11px] text-secondary">
                  Coba ubah periode ke &ldquo;Semua&rdquo; atau lakukan Clock-In
                  dari Beranda.
                </p>
              )}
            </div>
          ) : (
            <div className="divide-y divide-surface-variant/60">
              {filteredRecords.map((rec) => {
                const isExpanded = expandedId === rec.id;
                const routeLegs = rec.routeLegs ?? [];
                return (
                  <div
                    key={rec.id}
                    data-testid="history-attendance-row"
                    className="py-3 space-y-2.5"
                  >
                    <button
                      type="button"
                      data-testid="history-row-toggle"
                      onClick={() =>
                        setExpandedId((prev) =>
                          prev === rec.id ? null : rec.id,
                        )
                      }
                      className="w-full text-left flex items-start justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                            rec.clockOutAt
                              ? "bg-primary-fixed text-on-primary-fixed-variant"
                              : "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                          }`}
                        >
                          {rec.clockOutAt ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <Clock className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-on-surface truncate">
                            {formatDateId(rec.date)}
                          </p>
                          <p className="text-xs text-secondary font-mono truncate">
                            {formatTimeWib(rec.clockInAt)} –{" "}
                            {rec.clockOutAt
                              ? formatTimeWib(rec.clockOutAt)
                              : isActiveOpenShiftOnWibDate(rec, todayStr)
                                ? "Aktif"
                                : "Tanpa Clock-Out"}
                            {typeof rec.durationHours === "number" &&
                            Number.isFinite(rec.durationHours)
                              ? ` (${rec.durationHours.toFixed(1)} jam)`
                              : ""}
                          </p>
                          <p className="text-[11px] text-outline flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {rec.checkpointName || rec.clockInAddress || "-"}
                              {typeof rec.clockInDistanceMeters === "number"
                                ? ` · ${rec.clockInDistanceMeters}m`
                                : ""}
                            </span>
                          </p>
                          {((rec.checkpointCount ?? 0) > 0 ||
                            (rec.totalDistanceMeters ?? 0) > 0) && (
                            <p className="text-[10px] font-semibold text-primary flex items-center gap-1">
                              <Route className="w-3 h-3 shrink-0" />
                              <span>
                                {rec.checkpointCount ?? 0} CP ·{" "}
                                {formatDistanceMeters(
                                  rec.totalDistanceMeters ?? 0,
                                )}
                              </span>
                            </p>
                          )}
                          {rec.locationStatus &&
                            rec.locationStatus !== "unconfigured" && (
                              <div className="pt-0.5">
                                <LocationStatusBadge
                                  status={rec.locationStatus}
                                  size="xs"
                                />
                              </div>
                            )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                            rec.slaStatus === "on_time"
                              ? "bg-primary-fixed text-on-primary-fixed-variant"
                              : "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                          }`}
                        >
                          {rec.slaStatus === "on_time"
                            ? "On-Time"
                            : `Telat ${rec.lateMinutes ?? 0}m`}
                        </span>
                        <span className="text-secondary">
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div
                        data-testid="history-row-detail"
                        className="rounded-2xl bg-surface-container-low/80 border border-surface-variant/60 p-3 space-y-3 text-xs"
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <p className="text-[10px] font-semibold uppercase text-secondary">
                              Koordinat Masuk
                            </p>
                            <p className="font-mono text-[11px] text-on-surface mt-0.5">
                              {formatCoordPair(rec.clockInLat, rec.clockInLng)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold uppercase text-secondary">
                              Koordinat Keluar
                            </p>
                            <p className="font-mono text-[11px] text-on-surface mt-0.5">
                              {formatCoordPair(
                                rec.clockOutLat,
                                rec.clockOutLng,
                              )}
                            </p>
                          </div>
                        </div>

                        {/* Ringkasan Rute & Jarak Tempuh */}
                        <div className="rounded-xl bg-surface-container-lowest border border-surface-variant/60 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-on-surface inline-flex items-center gap-1.5">
                              <Route className="w-3.5 h-3.5 text-primary" />
                              Rute &amp; Jarak Tempuh
                            </span>
                            <span className="font-mono text-[11px] font-bold text-primary">
                              {formatDistanceMeters(
                                rec.totalDistanceMeters ?? 0,
                              )}
                            </span>
                          </div>
                          {routeLegs.length > 0 ? (
                            <ol className="space-y-1.5 text-[11px]">
                              {routeLegs.map((leg, idx) => (
                                <li
                                  key={`${leg.type}-${leg.sequence}-${idx}`}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <span className="text-on-surface truncate min-w-0 flex-1">
                                    <strong className="text-primary">
                                      {leg.type === "clock_in"
                                        ? "IN"
                                        : leg.type === "clock_out"
                                          ? "OUT"
                                          : `CP#${leg.sequence}`}
                                    </strong>{" "}
                                    {leg.label}
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="font-mono text-[10px] text-secondary">
                                      {leg.type === "clock_in"
                                        ? formatTimeWib(leg.time)
                                        : `+${formatDistanceMeters(leg.distanceFromPrevMeters)}`}
                                    </span>
                                    {leg.type === "checkpoint" &&
                                      leg.checkpointLogId && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDeleteError(null);
                                            setDeleteTarget({
                                              checkpointLogId:
                                                leg.checkpointLogId!,
                                              label: leg.label,
                                              sequence: leg.sequence,
                                              shiftDate: rec.date,
                                            });
                                          }}
                                          aria-label={`Hapus checkpoint ${leg.label}`}
                                          data-testid={`history-delete-checkpoint-${leg.checkpointLogId}`}
                                          className="w-11 h-11 min-w-11 min-h-11 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-rose-700 flex items-center justify-center shrink-0 transition-colors"
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </button>
                                      )}
                                  </div>
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <p className="text-[11px] text-secondary">
                              Belum ada checkpoint pada shift ini.
                            </p>
                          )}
                        </div>

                        {rec.locationNote && (
                          <p className="text-[11px] text-secondary">
                            Catatan:{" "}
                            <span className="text-on-surface font-medium">
                              {rec.locationNote}
                            </span>
                          </p>
                        )}

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          {rec.clockInPhoto && (
                            <div className="space-y-1">
                              <p className="text-[10px] font-semibold text-secondary">
                                Foto Clock-In
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setPhotoPreview({
                                    src: rec.clockInPhoto || null,
                                    title: "Foto Verifikasi Clock-In",
                                    subtitle: `${formatDateId(rec.date)} · ${formatTimeWib(rec.clockInAt)}`,
                                  })
                                }
                                aria-label="Perbesar Foto Clock-In"
                                className="w-full block rounded-xl overflow-hidden border border-surface-variant hover:border-primary/60 transition-colors focus-visible:outline-2 focus-visible:outline-primary"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={rec.clockInPhoto}
                                  alt="Foto Verifikasi Clock-In"
                                  className="w-full h-24 object-cover"
                                />
                              </button>
                            </div>
                          )}
                          {rec.clockOutPhoto && (
                            <div className="space-y-1">
                              <p className="text-[10px] font-semibold text-secondary">
                                Foto Clock-Out
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setPhotoPreview({
                                    src: rec.clockOutPhoto || null,
                                    title: "Foto Verifikasi Clock-Out",
                                    subtitle: `${formatDateId(rec.date)} · ${formatTimeWib(rec.clockOutAt)}`,
                                  })
                                }
                                aria-label="Perbesar Foto Clock-Out"
                                className="w-full block rounded-xl overflow-hidden border border-surface-variant hover:border-primary/60 transition-colors focus-visible:outline-2 focus-visible:outline-primary"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={rec.clockOutPhoto}
                                  alt="Foto Verifikasi Clock-Out"
                                  className="w-full h-24 object-cover"
                                />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {deleteTarget && (
        <MobileBottomSheet
          open={Boolean(deleteTarget)}
          title="Hapus Checkpoint?"
          subtitle={`CP#${deleteTarget.sequence} · ${deleteTarget.label}`}
          eyebrow="Konfirmasi Penghapusan"
          dismissible={!deleting}
          testId="history-delete-checkpoint-sheet"
          onClose={() => {
            if (!deleting) {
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
                disabled={deleting}
                data-testid="history-cancel-delete-checkpoint-btn"
                className="min-h-11 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteCheckpoint}
                disabled={deleting}
                data-testid="history-confirm-delete-checkpoint-btn"
                className="min-h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {deleting ? (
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
              Checkpoint pada shift tanggal{" "}
              <strong className="text-on-surface">
                {formatDateId(deleteTarget.shiftDate)}
              </strong>{" "}
              akan dihapus permanen. Urutan checkpoint dan total jarak tempuh
              rute shift ini akan diperbarui otomatis.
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
        open={Boolean(photoPreview)}
        src={photoPreview?.src ?? null}
        title={photoPreview?.title ?? "Preview Foto"}
        subtitle={photoPreview?.subtitle ?? null}
        onClose={() => setPhotoPreview(null)}
      />
    </div>
  );
}
