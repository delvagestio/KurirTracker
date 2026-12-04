"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  FileCheck2,
  FileSpreadsheet,
  MapPin,
  Receipt,
  RefreshCw,
  Route,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import {
  formatDistanceMeters,
  isActiveOpenShiftOnWibDate,
  isShiftOnWibDate,
} from "@/lib/geo-distance";
import {
  formatDateId,
  formatRupiah,
  formatTimeWib,
  getDaysAgoYmdClient,
  getTodayYmdClient,
  isUnauthorizedError,
  kurirApi,
} from "@/lib/kurir-client-api";
import type {
  CourierWithShift,
  EnrichedAttendanceRecord,
  SafeKurirUser,
} from "@/types/kurir";

interface OwnerDashboardViewProps {
  user: SafeKurirUser;
  couriers: CourierWithShift[];
  records: EnrichedAttendanceRecord[];
  serverDate?: string;
  lastSyncedAt?: string | null;
  syncing?: boolean;
  syncError?: string | null;
  onRefresh?: () => void;
  onSessionExpired: (message?: string) => void;
  onGoCouriers: () => void;
  onGoSchedule: () => void;
  onGoTimeOff: () => void;
  onGoLiveMap: () => void;
  onGoExport: () => void;
  onGoProfile: () => void;
}

export function OwnerDashboardView({
  user,
  couriers,
  records,
  serverDate,
  lastSyncedAt,
  syncing = false,
  syncError = null,
  onRefresh,
  onSessionExpired,
  onGoCouriers,
  onGoSchedule,
  onGoTimeOff,
  onGoLiveMap,
  onGoExport,
  onGoProfile,
}: OwnerDashboardViewProps) {
  const [period, setPeriod] = useState<"today" | "7days" | "all">("today");
  const [selectedCourier, setSelectedCourier] = useState<string>("all");
  const [allRecordsCache, setAllRecordsCache] = useState<
    EnrichedAttendanceRecord[] | null
  >(null);
  const [allLoaded, setAllLoaded] = useState(false);
  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);

  const loadingAll = period === "all" && !allLoaded;

  // Muat data historis lengkap dari API saat Owner memilih "Semua"
  useEffect(() => {
    if (period !== "all") return;
    let active = true;
    kurirApi
      .attendance({ includePhotos: "false" })
      .then((res) => {
        if (!active) return;
        setAllRecordsCache(res.records || []);
        setAllLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        if (isUnauthorizedError(err)) {
          onSessionExpired(err instanceof Error ? err.message : undefined);
          return;
        }
        setAllLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [period, onSessionExpired]);

  const todayStr = serverDate || getTodayYmdClient();
  const sevenDaysAgoStr = getDaysAgoYmdClient(6);
  const sourceRecords =
    period === "all" && allRecordsCache ? allRecordsCache : records;

  const filtered = sourceRecords.filter((r) => {
    if (selectedCourier !== "all" && r.userId !== selectedCourier) return false;
    if (period === "today") return isShiftOnWibDate(r, todayStr);
    if (period === "7days") return r.date >= sevenDaysAgoStr;
    return true;
  });

  return (
    <div
      data-testid="owner-dashboard-view"
      className="flex flex-col w-full min-h-dvh bg-surface pb-8"
    >
      {/* Uniform Deep-Teal Hero Band (Seragam dengan Tampilan Kurir) */}
      <section className="relative bg-gradient-to-b from-[#094C46] to-[#0F766E] text-white safe-top pb-14 rounded-b-[28px]">
        <div className="px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onGoProfile}
            data-testid="owner-profile-btn"
            className="flex items-center gap-3 min-w-0 text-left group"
          >
            <div className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={user.avatarUrl || "/logo-icon.png"}
                alt={user.name}
                className="w-11 h-11 rounded-full object-cover ring-2 ring-white/40 shadow-sm bg-teal-900"
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0B5D56] bg-emerald-400"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <h1 className="text-[16px] font-headline font-bold tracking-[-0.015em] text-white truncate">
                  Halo, {user.name}
                </h1>
                <ChevronRight className="w-4 h-4 text-teal-200/80 shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <p className="text-[11px] font-medium text-teal-100/85 truncate">
                Dashboard Administrator · {couriers.length} Kurir
              </p>
            </div>
          </button>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={syncing || loadingAll}
              aria-label="Sinkronkan Data Real-Time"
              className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 border border-white/15 flex items-center justify-center text-white transition-colors disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${syncing || loadingAll ? "animate-spin" : ""}`}
              />
            </button>
          )}
        </div>
      </section>

      {/* 1. Paling Atas: Status Kurir Hari Ini */}
      <div className="-mt-9 w-full px-4 relative z-20 space-y-3">
        {syncError && (
          <div
            role="alert"
            className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-center gap-2 shadow-xs"
          >
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span className="truncate">{syncError}</span>
          </div>
        )}

        <section
          data-testid="owner-fleet-status-section"
          className="rounded-[24px] overflow-hidden bg-surface-container-lowest shadow-[0_10px_28px_rgba(9,76,70,0.10)] border border-teal-950/10"
        >
          {/* Soft-Mint Cap */}
          <div className="bg-[#E6F6F3] border-b border-teal-900/10 px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-[#0F766E]/12 text-[#0B5D56] flex items-center justify-center shrink-0">
                <Users className="w-3.5 h-3.5" />
              </span>
              <h2 className="text-xs font-headline font-bold text-[#083B37] truncate">
                Status Kurir Hari Ini · {formatDateId(todayStr)}
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] font-mono font-semibold text-[#0B5D56]">
                {lastSyncedAt ? formatTimeWib(lastSyncedAt) : "Live"}
              </span>
            </div>
          </div>

          <div className="px-4 py-2.5">
            {couriers.length === 0 ? (
              <p className="text-xs text-secondary py-3 text-center">
                Belum ada akun kurir aktif terdaftar.
              </p>
            ) : (
              <div className="divide-y divide-surface-variant/50">
                {couriers.map((c) => {
                  const shift = c.activeShift;
                  const isWorking = Boolean(
                    shift &&
                      shift.status === "working" &&
                      shift.clockInAt &&
                      shift.date === todayStr,
                  );
                  const isCompletedToday = Boolean(
                    shift &&
                      shift.status === "completed" &&
                      shift.clockInAt &&
                      isShiftOnWibDate(
                        { date: shift.date, clockOutAt: shift.clockOutAt },
                        todayStr,
                      ),
                  );
                  return (
                    <div
                      key={c.id}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={c.avatarUrl || "/logo-icon.png"}
                          alt={c.name}
                          className="w-9 h-9 rounded-full object-cover border border-surface-variant/70 bg-surface-container-low shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-on-surface truncate">
                            {c.name}
                          </p>
                          <p className="text-[10.5px] text-secondary flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 shrink-0 text-primary" />
                            <span className="truncate">
                              {isWorking && shift?.clockInAt
                                ? `Clock-In ${formatTimeWib(shift.clockInAt)} · ${shift.lastAddress || c.area}`
                                : isCompletedToday && shift?.clockInAt
                                  ? `Masuk ${formatTimeWib(shift.clockInAt)}${shift.clockOutAt ? ` · Pulang ${formatTimeWib(shift.clockOutAt)}` : ""}`
                                  : c.area || "Area Operasional"}
                            </span>
                          </p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                          isWorking
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : isCompletedToday
                              ? "bg-primary-fixed text-on-primary-fixed-variant"
                              : "bg-surface-container-low text-secondary"
                        }`}
                      >
                        {isWorking && (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"
                          />
                        )}
                        {isWorking
                          ? "Bertugas"
                          : isCompletedToday
                            ? "Selesai"
                            : "Belum Absen"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-2 mt-1 border-t border-surface-variant/50 flex justify-end">
              <button
                type="button"
                onClick={onGoCouriers}
                className="compact-chip text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1"
              >
                <span>Kelola Kurir</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* 2. Button Shortcut (6 Menu Cepat 3x2) */}
      <section
        data-testid="owner-quick-menu"
        className="w-full mt-4 bg-surface-container-lowest border-y border-surface-variant/60 px-3 py-4"
      >
        <div className="grid grid-cols-3 gap-x-2 gap-y-3">
          {[
            {
              id: "kurir",
              label: "Kurir",
              Icon: UserCog,
              onClick: onGoCouriers,
            },
            {
              id: "jadwal",
              label: "Jadwal",
              Icon: CalendarDays,
              onClick: onGoSchedule,
            },
            {
              id: "timeoff",
              label: "Time Off",
              Icon: FileCheck2,
              onClick: onGoTimeOff,
            },
            {
              id: "rute",
              label: "Live Map",
              Icon: Compass,
              onClick: onGoLiveMap,
            },
            {
              id: "ekspor",
              label: "Invoicing",
              Icon: Receipt,
              onClick: onGoExport,
            },
            {
              id: "profil",
              label: "Profil",
              Icon: UserCheck,
              onClick: onGoProfile,
            },
          ].map(({ id, label, Icon, onClick }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              data-testid={`owner-menu-${id}`}
              className="flex flex-col items-center gap-1.5 py-1.5 rounded-2xl hover:bg-surface-container-low active:scale-[0.97] transition-all"
            >
              <span className="w-11 h-11 rounded-2xl flex items-center justify-center bg-primary-fixed/80 text-primary ring-1 ring-primary/10">
                <Icon className="w-5 h-5" />
              </span>
              <span className="text-[11px] leading-tight text-center font-semibold text-on-surface">
                {label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Aktivitas Kurir */}
      <div className="px-4 pt-4 space-y-3">
        <section
          data-testid="owner-activity-section"
          className="space-y-3"
        >
          <div className="flex items-center justify-between px-0.5">
            <h2 className="font-headline font-bold text-sm text-on-surface">
              Aktivitas Kurir ({filtered.length})
            </h2>
            <button
              type="button"
              onClick={onGoExport}
              className="compact-chip inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Buat Invoice</span>
            </button>
          </div>

          {/* Filter Periode & Kurir */}
          <div className="flex items-center justify-between gap-2 bg-surface-container-lowest p-2.5 rounded-2xl border border-surface-variant/60">
            <div className="inline-flex rounded-xl bg-surface-container-low p-1 gap-1">
              {(
                [
                  { id: "today", label: "Hari Ini" },
                  { id: "7days", label: "7 Hari" },
                  { id: "all", label: "Semua" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPeriod(item.id)}
                  className={`compact-chip px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                    period === item.id
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <select
              value={selectedCourier}
              onChange={(e) => setSelectedCourier(e.target.value)}
              aria-label="Filter Kurir"
              className="compact-chip max-w-[138px] h-8 px-2 rounded-xl bg-surface-container-low border border-surface-variant text-[11px] font-semibold text-on-surface truncate"
            >
              <option value="all">Semua ({couriers.length})</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-2xl p-6 text-center text-xs text-secondary border border-surface-variant/60">
              {loadingAll
                ? "Memuat seluruh riwayat absensi..."
                : "Belum ada aktivitas absensi kurir pada filter ini."}
            </div>
          ) : (
            filtered.slice(0, 20).map((rec) => {
              const isExpanded = expandedRecordId === rec.id;
              const legs = rec.routeLegs ?? [];
              return (
                <article
                  key={rec.id}
                  className="bg-surface-container-lowest rounded-2xl p-3.5 shadow-xs border border-surface-variant/60 space-y-2.5"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedRecordId((prev) =>
                        prev === rec.id ? null : rec.id,
                      )
                    }
                    className="w-full text-left flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={rec.avatarUrl || rec.clockInPhoto || "/logo-icon.png"}
                        alt={rec.courierName}
                        className="w-10 h-10 rounded-xl object-cover bg-surface-container shrink-0 border border-surface-variant/60"
                      />
                      <div className="min-w-0">
                        <p className="font-headline font-bold text-sm text-on-surface truncate">
                          {rec.courierName}
                        </p>
                        <p className="text-[11px] text-secondary mt-0.5">
                          {formatDateId(rec.date)} ·{" "}
                          <span className="font-mono font-semibold text-on-surface">
                            {rec.durationHours != null
                              ? `${rec.durationHours} jam`
                              : isActiveOpenShiftOnWibDate(rec, todayStr)
                                ? "Sedang Bertugas"
                                : "Tanpa Clock-Out"}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          rec.clockOutAt
                            ? "bg-primary-fixed text-on-primary-fixed-variant"
                            : isActiveOpenShiftOnWibDate(rec, todayStr)
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {rec.clockOutAt
                          ? "Selesai"
                          : isActiveOpenShiftOnWibDate(rec, todayStr)
                            ? "Aktif"
                            : "Tanpa Clock-Out"}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-secondary" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-secondary" />
                      )}
                    </div>
                  </button>

                  <div className="grid grid-cols-2 gap-2 bg-surface-container-low/80 rounded-xl p-2.5 text-[11px]">
                    <div>
                      <p className="text-[10px] text-secondary font-medium">
                        Masuk: {formatTimeWib(rec.clockInAt)}
                      </p>
                      <p className="font-semibold text-on-surface truncate mt-0.5">
                        {rec.clockInAddress}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-secondary font-medium">
                        Pulang:{" "}
                        {rec.clockOutAt
                          ? formatTimeWib(rec.clockOutAt)
                          : isActiveOpenShiftOnWibDate(rec, todayStr)
                            ? "Aktif"
                            : "Tanpa Clock-Out"}
                      </p>
                      <p className="font-semibold text-on-surface truncate mt-0.5">
                        {rec.clockOutAddress ||
                          (isActiveOpenShiftOnWibDate(rec, todayStr)
                            ? "Sedang bertugas"
                            : "Belum Clock-Out")}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] px-1">
                    <span className="inline-flex items-center gap-1 text-primary font-semibold">
                      <Route className="w-3.5 h-3.5" />
                      {rec.checkpointCount ?? 0} CP ·{" "}
                      {formatDistanceMeters(rec.totalDistanceMeters ?? 0)}
                    </span>
                    <span className="font-mono font-bold text-on-surface">
                      {formatRupiah(rec.dailyFee)}
                    </span>
                  </div>

                  {isExpanded && (
                    <div className="pt-2 border-t border-surface-variant/60 space-y-2 text-[11px]">
                      {legs.length > 0 ? (
                        <ol className="space-y-1.5">
                          {legs.map((leg, idx) => (
                            <li
                              key={`${leg.type}-${idx}`}
                              className="flex items-start justify-between gap-2 bg-surface-container-low/60 px-2.5 py-1.5 rounded-lg"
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
                        <p className="text-secondary">
                          Belum ada titik checkpoint tercatat pada shift ini.
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
