"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  RefreshCw,
  Route,
} from "lucide-react";
import { LocationStatusBadge } from "@/components/kurir/LocationStatusBadge";
import {
  formatCoordPair,
  formatDistanceMeters,
} from "@/lib/geo-distance";
import {
  formatDateId,
  formatTimeWib,
  getDaysAgoYmdClient,
  getTodayYmdClient,
  kurirApi,
} from "@/lib/kurir-client-api";
import type { EnrichedAttendanceRecord, SafeKurirUser } from "@/types/kurir";

type PeriodFilter = "7d" | "30d" | "all";
type SlaFilter = "all" | "on_time" | "late";

interface CourierAttendanceHistoryViewProps {
  user: SafeKurirUser;
  initialRecords?: EnrichedAttendanceRecord[];
  onBack: () => void;
}

export function CourierAttendanceHistoryView({
  user,
  initialRecords = [],
  onBack,
}: CourierAttendanceHistoryViewProps) {
  const [period, setPeriod] = useState<PeriodFilter>("30d");
  const [slaFilter, setSlaFilter] = useState<SlaFilter>("all");
  const [records, setRecords] =
    useState<EnrichedAttendanceRecord[]>(initialRecords);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const requestKey = `${user.id}:${period}:${refreshTick}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    const today = getTodayYmdClient();
    const params =
      period === "7d"
        ? { startDate: getDaysAgoYmdClient(6), endDate: today }
        : period === "30d"
          ? { startDate: getDaysAgoYmdClient(29), endDate: today }
          : {};

    kurirApi
      .attendance(params)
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
  }, [period, requestKey]);

  const filteredRecords = useMemo(() => {
    if (slaFilter === "all") return records;
    return records.filter((r) => r.slaStatus === slaFilter);
  }, [records, slaFilter]);

  const counts = useMemo(
    () => ({
      all: records.length,
      on_time: records.filter((r) => r.slaStatus === "on_time").length,
      late: records.filter((r) => r.slaStatus === "late").length,
    }),
    [records],
  );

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
                Rekam Kehadiran Kurir
              </p>
              <h2 className="font-headline font-bold text-lg text-white truncate">
                Riwayat Absensi
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
            aria-label="Segarkan Riwayat Absensi"
            className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center transition-colors disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </section>

      <div className="w-full px-4 -mt-5 relative z-20 space-y-4">
        {/* Filter Card */}
        <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-sm border border-surface-variant/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-on-surface">
              <CalendarDays className="w-4 h-4 text-primary" />
              <span>Periode</span>
            </div>
            <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl">
              {(
                [
                  { id: "7d", label: "7 Hari" },
                  { id: "30d", label: "30 Hari" },
                  { id: "all", label: "Semua" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`compact-chip px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                    period === opt.id
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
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
                              : "Aktif"}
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
                                  className="flex items-start justify-between gap-2"
                                >
                                  <span className="text-on-surface truncate">
                                    <strong className="text-primary">
                                      {leg.type === "clock_in"
                                        ? "IN"
                                        : leg.type === "clock_out"
                                          ? "OUT"
                                          : `CP#${leg.sequence}`}
                                    </strong>{" "}
                                    {leg.label}
                                  </span>
                                  <span className="font-mono text-[10px] text-secondary shrink-0">
                                    {leg.type === "clock_in"
                                      ? formatTimeWib(leg.time)
                                      : `+${formatDistanceMeters(leg.distanceFromPrevMeters)}`}
                                  </span>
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
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={rec.clockInPhoto}
                                alt="Foto Verifikasi Clock-In"
                                className="w-full h-24 rounded-xl object-cover border border-surface-variant"
                              />
                            </div>
                          )}
                          {rec.clockOutPhoto && (
                            <div className="space-y-1">
                              <p className="text-[10px] font-semibold text-secondary">
                                Foto Clock-Out
                              </p>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={rec.clockOutPhoto}
                                alt="Foto Verifikasi Clock-Out"
                                className="w-full h-24 rounded-xl object-cover border border-surface-variant"
                              />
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
    </div>
  );
}
