"use client";

import { useEffect, useState } from "react";
import {
  AlarmClockPlus,
  AlertTriangle,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flag,
  Info,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  Route,
  Wallet,
} from "lucide-react";
import { LocationStatusBadge } from "@/components/kurir/LocationStatusBadge";
import {
  formatDistanceMeters,
  isActiveOpenShiftOnWibDate,
  isShiftOnWibDate,
} from "@/lib/geo-distance";
import {
  formatDateId,
  formatTimeWib,
  getTodayYmdClient,
} from "@/lib/kurir-client-api";
import type {
  EnrichedAttendanceRecord,
  SafeKurirUser,
} from "@/types/kurir";
import type { MyScheduleOverviewResponse } from "@/types/schedule";

interface CourierHomeViewProps {
  user: SafeKurirUser;
  records: EnrichedAttendanceRecord[];
  currentShift?: EnrichedAttendanceRecord | null;
  serverDate?: string;
  mySchedule?: MyScheduleOverviewResponse | null;
  lastSyncedAt?: string | null;
  syncing?: boolean;
  syncError?: string | null;
  onRefresh?: () => void;
  onStartClockIn: () => void;
  onStartClockOut: () => void;
  onOpenSchedule?: () => void;
  onOpenLeave?: () => void;
  onOpenCheckpoint?: () => void;
  onOpenProfile?: () => void;
  onOpenHistory?: () => void;
}

export function CourierHomeView({
  user,
  records,
  currentShift,
  serverDate,
  mySchedule,
  syncing = false,
  syncError = null,
  onRefresh,
  onStartClockIn,
  onStartClockOut,
  onOpenSchedule,
  onOpenLeave,
  onOpenCheckpoint,
  onOpenProfile,
  onOpenHistory,
}: CourierHomeViewProps) {
  const [featureNotice, setFeatureNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!featureNotice) return;
    const id = window.setTimeout(() => setFeatureNotice(null), 3000);
    return () => window.clearTimeout(id);
  }, [featureNotice]);

  const todayStr = serverDate || getTodayYmdClient();
  const openShift =
    records.find((r) => isActiveOpenShiftOnWibDate(r, todayStr)) ||
    (currentShift && isActiveOpenShiftOnWibDate(currentShift, todayStr)
      ? currentShift
      : null);
  const todayRecord =
    openShift ||
    records.find((r) => isShiftOnWibDate(r, todayStr)) ||
    (currentShift && isShiftOnWibDate(currentShift, todayStr)
      ? currentShift
      : null);

  const placementName =
    mySchedule?.workLocation?.name || user.area || "Area Operasional";
  const defaultArea =
    mySchedule?.defaultShift?.area || user.area || "Area Operasional";
  const defaultLabel = mySchedule?.defaultShift?.label || `Shift ${defaultArea}`;
  const defaultStart = mySchedule?.defaultShift?.startTime || "08:00";
  const defaultEnd = mySchedule?.defaultShift?.endTime || "17:00";

  let shiftSummaryText = `Shift: ${defaultLabel} (${defaultStart} - ${defaultEnd})`;
  if (mySchedule?.today?.status === "scheduled" && mySchedule.today.shift) {
    const s = mySchedule.today.shift;
    shiftSummaryText = `Shift: ${s.area || defaultArea} (${s.startTime} - ${s.endTime})`;
  } else if (
    mySchedule?.today?.status === "on_leave" &&
    mySchedule.today.leave
  ) {
    shiftSummaryText = `Shift: Sedang Izin (${mySchedule.today.leave.type})`;
  }

  return (
    <div className="flex flex-col w-full min-h-dvh bg-surface">
      {/* Clean Deep-Teal Header Band */}
      <section className="relative bg-gradient-to-b from-[#094C46] to-[#0F766E] text-white safe-top pb-14 rounded-b-[28px]">
        <div className="px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onOpenProfile}
            data-testid="beranda-profile-btn"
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
                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0B5D56] ${
                  openShift ? "bg-emerald-400" : "bg-teal-200"
                }`}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <h2 className="text-[16px] font-headline font-bold tracking-[-0.015em] text-white truncate">
                  Halo, {user.name}
                </h2>
                <ChevronRight className="w-4 h-4 text-teal-200/80 shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <p className="text-[11px] font-medium text-teal-100/85 truncate">
                {user.position || "Kurir Operasional"} · {user.employeeId}
              </p>
            </div>
          </button>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={syncing}
              aria-label="Sinkronkan Data"
              className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 border border-white/15 flex items-center justify-center text-white transition-colors disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`}
              />
            </button>
          )}
        </div>
      </section>

      {/* Unified Today's Attendance Card with Integrated Mint Placement Cap */}
      <div className="-mt-9 w-full px-4 relative z-20 space-y-2.5">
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
          data-testid="beranda-attendance-card"
          className="rounded-[24px] overflow-hidden bg-surface-container-lowest shadow-[0_10px_28px_rgba(9,76,70,0.10)] border border-teal-950/10"
        >
          {/* Integrated Soft-Mint Placement & Status Cap */}
          <div className="bg-[#E6F6F3] border-b border-teal-900/10 px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-[#0F766E]/12 text-[#0B5D56] flex items-center justify-center shrink-0">
                <MapPin className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-headline font-bold text-[#083B37] truncate">
                {placementName}
              </span>
            </div>
            <span
              data-testid="courier-shift-status"
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                openShift
                  ? "bg-emerald-600 text-white border-emerald-700/20"
                  : todayRecord?.clockOutAt
                    ? "bg-[#0F766E]/12 text-[#0B5D56] border-[#0F766E]/20"
                    : "bg-white text-[#0B5D56] border-teal-900/12 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  openShift
                    ? "bg-emerald-200 animate-pulse"
                    : todayRecord?.clockOutAt
                      ? "bg-teal-600"
                      : "bg-teal-500"
                }`}
              />
              {openShift
                ? "Sedang Bertugas"
                : todayRecord?.clockOutAt
                  ? "Shift Hari Ini Selesai"
                  : "Belum Clock-In"}
            </span>
          </div>

          {/* Attendance Body */}
          <div className="p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              {onOpenSchedule ? (
                <button
                  type="button"
                  onClick={onOpenSchedule}
                  data-testid="beranda-today-schedule-trigger"
                  className="inline-flex items-center gap-2 text-left group rounded-lg focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <CalendarDays className="w-4 h-4 text-primary shrink-0" />
                  <span className="font-headline font-bold text-sm text-on-surface group-hover:text-primary group-hover:underline truncate">
                    Hari Ini, {formatDateId(todayStr)}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-primary shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarDays className="w-4 h-4 text-primary shrink-0" />
                  <h3 className="font-headline font-bold text-sm text-on-surface truncate">
                    Hari Ini, {formatDateId(todayStr)}
                  </h3>
                </div>
              )}

              <p
                data-testid="courier-today-schedule-status"
                className="text-xs text-secondary flex items-center gap-2"
              >
                <Clock className="w-3.5 h-3.5 text-secondary shrink-0" />
                <span className="truncate">{shiftSummaryText}</span>
              </p>
            </div>

            {/* Clean Hairline-Divided Time Row */}
            <div className="grid grid-cols-2 divide-x divide-surface-variant/70 border-y border-surface-variant/60 py-3">
              <div data-testid="beranda-start-time" className="pr-3">
                <p className="text-[11px] text-secondary font-medium">
                  Jam Masuk
                </p>
                <p className="text-[15px] font-headline font-bold text-on-surface tabular-nums mt-0.5">
                  {todayRecord?.clockInAt
                    ? formatTimeWib(todayRecord.clockInAt)
                    : "-"}
                </p>
              </div>
              <div data-testid="beranda-end-time" className="pl-4">
                <p className="text-[11px] text-secondary font-medium">
                  Jam Pulang
                </p>
                <p className="text-[15px] font-headline font-bold text-on-surface tabular-nums mt-0.5">
                  {todayRecord?.clockOutAt
                    ? formatTimeWib(todayRecord.clockOutAt)
                    : "-"}
                </p>
              </div>
            </div>

            {/* Ringkasan Rute & Jarak Hari Ini bila sudah Clock-In */}
            {todayRecord && (
              <div
                data-testid="beranda-route-summary"
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-container-low text-xs"
              >
                <span className="inline-flex items-center gap-1.5 text-secondary font-medium">
                  <Route className="w-3.5 h-3.5 text-primary" />
                  <span>
                    {todayRecord.checkpointCount ?? 0} Checkpoint tercatat
                  </span>
                </span>
                <span className="font-mono font-bold text-primary">
                  {formatDistanceMeters(todayRecord.totalDistanceMeters ?? 0)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onStartClockIn}
                disabled={Boolean(openShift)}
                data-testid="start-clock-in-btn"
                className="min-h-11 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm flex items-center justify-center gap-2 shadow-[0_3px_10px_rgba(15,118,110,0.22)] transition-all active:scale-[0.98] disabled:opacity-40 disabled:shadow-none disabled:pointer-events-none"
              >
                <LogIn className="w-4 h-4" />
                <span>Clock-In</span>
              </button>

              <button
                type="button"
                onClick={onStartClockOut}
                disabled={!openShift}
                data-testid="start-clock-out-btn"
                className="min-h-11 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm flex items-center justify-center gap-2 shadow-[0_3px_10px_rgba(15,118,110,0.22)] transition-all active:scale-[0.98] disabled:opacity-40 disabled:shadow-none disabled:pointer-events-none"
              >
                <LogOut className="w-4 h-4" />
                <span>Clock-Out</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* 5-Button Quick Menu Shortcuts: Jadwal | Time Off | Checkpoint | Overtime | Income */}
      <section
        data-testid="beranda-quick-menu"
        className="w-full mt-4 bg-surface-container-lowest border-y border-surface-variant/60 px-3 py-4 space-y-3"
      >
        <div className="grid grid-cols-5 gap-1">
          <button
            type="button"
            onClick={onOpenSchedule}
            data-testid="quick-menu-jadwal"
            className="flex flex-col items-center gap-1.5 py-1 rounded-2xl hover:bg-surface-container-low active:scale-[0.97] transition-all"
          >
            <span className="w-11 h-11 rounded-2xl bg-primary-fixed/80 text-primary flex items-center justify-center ring-1 ring-primary/10">
              <CalendarDays className="w-5 h-5" />
            </span>
            <span className="text-[10.5px] font-semibold text-on-surface leading-tight text-center">
              Jadwal
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenLeave}
            data-testid="quick-menu-timeoff"
            className="flex flex-col items-center gap-1.5 py-1 rounded-2xl hover:bg-surface-container-low active:scale-[0.97] transition-all"
          >
            <span className="w-11 h-11 rounded-2xl bg-primary-fixed/80 text-primary flex items-center justify-center ring-1 ring-primary/10">
              <CalendarOff className="w-5 h-5" />
            </span>
            <span className="text-[10.5px] font-semibold text-on-surface leading-tight text-center">
              Time Off
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenCheckpoint}
            data-testid="quick-menu-checkpoint"
            className="flex flex-col items-center gap-1.5 py-1 rounded-2xl hover:bg-surface-container-low active:scale-[0.97] transition-all"
          >
            <span className="relative w-11 h-11 rounded-2xl bg-primary-fixed/80 text-primary flex items-center justify-center ring-1 ring-primary/10">
              <Flag className="w-5 h-5" />
              {openShift && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-surface-container-lowest"
                />
              )}
            </span>
            <span className="text-[10.5px] font-semibold text-on-surface leading-tight text-center">
              Checkpoint
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFeatureNotice("Fitur Overtime segera hadir")}
            data-testid="quick-menu-overtime"
            className="flex flex-col items-center gap-1.5 py-1 rounded-2xl hover:bg-surface-container-low active:scale-[0.97] transition-all"
          >
            <span className="w-11 h-11 rounded-2xl bg-surface-container text-secondary flex items-center justify-center ring-1 ring-surface-variant">
              <AlarmClockPlus className="w-5 h-5" />
            </span>
            <span className="text-[10.5px] font-semibold text-secondary leading-tight text-center">
              Overtime
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFeatureNotice("Fitur Income segera hadir")}
            data-testid="quick-menu-income"
            className="flex flex-col items-center gap-1.5 py-1 rounded-2xl hover:bg-surface-container-low active:scale-[0.97] transition-all"
          >
            <span className="w-11 h-11 rounded-2xl bg-surface-container text-secondary flex items-center justify-center ring-1 ring-surface-variant">
              <Wallet className="w-5 h-5" />
            </span>
            <span className="text-[10.5px] font-semibold text-secondary leading-tight text-center">
              Income
            </span>
          </button>
        </div>

        {featureNotice && (
          <div
            role="status"
            data-testid="feature-unavailable-notice"
            className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-medium text-amber-900 flex items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-2">
              <Info className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{featureNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setFeatureNotice(null)}
              className="compact-chip text-[11px] font-semibold text-amber-800 hover:underline"
            >
              Tutup
            </button>
          </div>
        )}
      </section>

      {/* Recent Attendance History */}
      <section className="w-full flex-1 mt-2.5 bg-surface-container-lowest border-t border-surface-variant/60 px-4 pt-5 pb-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-headline font-bold text-on-surface">
            Riwayat Absensi Terakhir
          </h3>
          {onOpenHistory && (
            <button
              type="button"
              onClick={onOpenHistory}
              data-testid="see-all-attendance-btn"
              className="compact-chip inline-flex items-center gap-0.5 text-xs font-semibold text-primary hover:underline shrink-0"
            >
              <span>Lihat Semua</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {records.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center text-center gap-2">
            <div className="w-12 h-12 rounded-2xl bg-surface-container-low text-outline flex items-center justify-center">
              <Clock className="w-6 h-6" />
            </div>
            <p className="text-xs font-semibold text-on-surface">
              Belum ada riwayat absensi
            </p>
            <p className="text-[11px] text-secondary max-w-[240px]">
              Silakan lakukan Clock-In saat tiba di area penempatan kerja Anda.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-surface-variant/60">
            {records.slice(0, 5).map((rec) => (
              <div
                key={rec.id}
                className="py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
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
                  <div className="min-w-0">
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
                    </p>
                    <p className="text-[10px] text-outline flex items-center gap-1 truncate mt-0.5">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{rec.clockInAddress}</span>
                    </p>
                    {((rec.checkpointCount ?? 0) > 0 ||
                      (rec.totalDistanceMeters ?? 0) > 0) && (
                      <p className="text-[10px] text-primary font-semibold flex items-center gap-1 mt-0.5">
                        <Route className="w-3 h-3 shrink-0" />
                        <span>
                          {rec.checkpointCount ?? 0} CP ·{" "}
                          {formatDistanceMeters(rec.totalDistanceMeters ?? 0)}
                        </span>
                      </p>
                    )}
                    {rec.locationStatus &&
                      rec.locationStatus !== "unconfigured" && (
                        <div className="mt-0.5">
                          <LocationStatusBadge
                            status={rec.locationStatus}
                            size="xs"
                          />
                        </div>
                      )}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0 ${
                    rec.slaStatus === "on_time"
                      ? "bg-primary-fixed text-on-primary-fixed-variant"
                      : "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                  }`}
                >
                  {rec.slaStatus === "on_time"
                    ? "On-Time"
                    : `Telat ${rec.lateMinutes}m`}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
