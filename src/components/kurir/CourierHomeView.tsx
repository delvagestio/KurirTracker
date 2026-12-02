"use client";

import { useEffect, useState } from "react";
import {
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { LocationStatusBadge } from "@/components/kurir/ComplianceStatusBadge";
import {
  formatDateId,
  formatTimeWib,
  getTodayYmdClient,
} from "@/lib/kurir-client-api";
import type {
  EnrichedAttendanceRecord,
  SafeKurirUser,
  SlaConfig,
} from "@/types/kurir";
import type { MyScheduleOverviewResponse } from "@/types/schedule";

interface CourierHomeViewProps {
  user: SafeKurirUser;
  records: EnrichedAttendanceRecord[];
  mySchedule?: MyScheduleOverviewResponse | null;
  slaConfig?: SlaConfig;
  lastSyncedAt?: string | null;
  syncing?: boolean;
  onRefresh?: () => void;
  onStartClockIn: () => void;
  onStartClockOut: () => void;
  onOpenSchedule?: () => void;
}

export function CourierHomeView({
  user,
  records,
  mySchedule,
  slaConfig,
  lastSyncedAt,
  syncing = false,
  onRefresh,
  onStartClockIn,
  onStartClockOut,
  onOpenSchedule,
}: CourierHomeViewProps) {
  const [clockText, setClockText] = useState("");

  useEffect(() => {
    const update = () => {
      setClockText(
        new Date().toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }),
      );
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);

  const todayStr = getTodayYmdClient();
  const todayRecord = records.find((r) => r.date === todayStr);
  const openShift = records.find((r) => !r.clockOutAt);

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

  const totalHadir = records.length;
  const totalOnTime = records.filter((r) => r.slaStatus === "on_time").length;
  const totalHours = records.reduce(
    (acc, r) => acc + (r.durationHours || 0),
    0,
  );

  return (
    <div className="flex flex-col w-full px-4 py-4 space-y-4">
      {/* Header Kurir Ringkas */}
      <section className="rounded-2xl bg-primary-container text-white p-4 shadow-sm flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-100">
              {clockText || "--:--:--"} WIB
            </p>
            <span
              data-testid="courier-shift-status"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold text-white"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  openShift ? "bg-emerald-300 animate-pulse" : "bg-teal-200"
                }`}
              />
              {openShift
                ? "Sedang Bertugas"
                : todayRecord?.clockOutAt
                  ? "Shift Hari Ini Selesai"
                  : "Belum Clock-In"}
            </span>
          </div>
          <h2 className="text-lg font-headline font-bold mt-1 truncate">
            {user.name}
          </h2>
          <p className="text-xs text-teal-100/90 truncate">
            {user.employeeId} • {user.area}
          </p>
        </div>
        <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
          <BadgeCheck className="w-6 h-6 text-teal-100" />
        </div>
      </section>

      {/* Kartu Absensi & Shift Hari Ini (Referensi Layout dengan Tema KurirTracker) */}
      <section
        data-testid="beranda-attendance-card"
        className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm border border-surface-variant/60 space-y-4"
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarDays className="w-4 h-4 text-primary shrink-0" />
              <h3 className="font-headline font-bold text-base text-on-surface truncate">
                Hari Ini, {formatDateId(todayStr)}
              </h3>
            </div>
            {onOpenSchedule && (
              <button
                type="button"
                onClick={onOpenSchedule}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-primary hover:underline shrink-0"
              >
                <span>Jadwal</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <p
            data-testid="courier-today-schedule-status"
            className="text-xs text-secondary flex items-center gap-2"
          >
            <Clock className="w-4 h-4 text-secondary shrink-0" />
            <span className="truncate">{shiftSummaryText}</span>
          </p>
        </div>

        <div className="border-t border-surface-variant/60" />

        <div className="grid grid-cols-2 gap-4">
          <div data-testid="beranda-start-time">
            <p className="text-xs text-secondary font-medium">Jam Masuk</p>
            <p className="text-base font-headline font-bold text-on-surface font-mono mt-1">
              {todayRecord?.clockInAt
                ? formatTimeWib(todayRecord.clockInAt)
                : "-"}
            </p>
          </div>
          <div data-testid="beranda-end-time">
            <p className="text-xs text-secondary font-medium">Jam Keluar</p>
            <p className="text-base font-headline font-bold text-on-surface font-mono mt-1">
              {todayRecord?.clockOutAt
                ? formatTimeWib(todayRecord.clockOutAt)
                : "-"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={onStartClockIn}
            disabled={Boolean(openShift)}
            data-testid="start-clock-in-btn"
            className="h-11 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none"
          >
            <LogIn className="w-4 h-4" />
            <span>Clock-In</span>
          </button>

          <button
            type="button"
            onClick={onStartClockOut}
            disabled={!openShift}
            data-testid="start-clock-out-btn"
            className="h-11 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none"
          >
            <LogOut className="w-4 h-4" />
            <span>Clock-Out</span>
          </button>
        </div>
      </section>

      {/* Ringkasan Performa Saya */}
      <section className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant/50 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-headline font-bold text-on-surface">
            Ringkasan Performa Saya
          </h3>
          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={syncing}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`}
              />
              <span>
                {lastSyncedAt
                  ? `Sinkron ${formatTimeWib(lastSyncedAt)}`
                  : "Sinkron"}
              </span>
            </button>
          ) : (
            <span className="text-[11px] font-semibold text-primary">
              Tercatat
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          <div className="bg-surface-container-low rounded-xl p-3 text-center">
            <p className="text-[11px] text-secondary font-medium">Hadir</p>
            <p className="text-2xl font-headline font-bold text-primary mt-0.5">
              {totalHadir}
            </p>
          </div>
          <div className="bg-surface-container-low rounded-xl p-3 text-center">
            <p className="text-[11px] text-secondary font-medium">Tepat SLA</p>
            <p className="text-2xl font-headline font-bold text-primary-container mt-0.5">
              {totalOnTime}
            </p>
          </div>
          <div className="bg-surface-container-low rounded-xl p-3 text-center">
            <p className="text-[11px] text-secondary font-medium">Total Jam</p>
            <p className="text-2xl font-headline font-bold text-on-surface mt-0.5">
              {totalHours.toFixed(1)}
            </p>
          </div>
        </div>
      </section>

      {/* Riwayat Absensi Terakhir */}
      <section className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant/50 space-y-3">
        <h3 className="text-sm font-headline font-bold text-on-surface">
          Riwayat Absensi Terakhir
        </h3>
        {records.length === 0 ? (
          <p className="text-xs text-secondary py-4 text-center">
            Belum ada riwayat absensi. Silakan lakukan Clock-In.
          </p>
        ) : (
          <div className="divide-y divide-surface-variant/60">
            {records.slice(0, 5).map((rec) => (
              <div
                key={rec.id}
                className="py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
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
                    {rec.checkpointName && (
                      <p className="text-[10px] text-secondary truncate">
                        {rec.checkpointName}
                        {typeof rec.clockInDistanceMeters === "number"
                          ? ` · ${rec.clockInDistanceMeters}m`
                          : ""}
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
                    <p className="text-xs text-secondary font-mono truncate">
                      {formatTimeWib(rec.clockInAt)} –{" "}
                      {rec.clockOutAt ? formatTimeWib(rec.clockOutAt) : "Aktif"}
                    </p>
                    <p className="text-[10px] text-outline flex items-center gap-1 truncate mt-0.5">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{rec.clockInAddress}</span>
                    </p>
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
