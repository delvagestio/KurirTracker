"use client";

import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  MapPin,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  Users,
} from "lucide-react";
import { MapClusterCard } from "@/components/kurir/MapClusterCard";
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
  DailySummaryRecord,
  EnrichedAttendanceRecord,
  SlaConfig,
} from "@/types/kurir";

interface OwnerDashboardViewProps {
  couriers: CourierWithShift[];
  records: EnrichedAttendanceRecord[];
  slaConfig: SlaConfig;
  dailySummary: Record<string, DailySummaryRecord>;
  lastSyncedAt?: string | null;
  syncing?: boolean;
  onRefresh?: () => void;
  onSlaUpdated: (updated: SlaConfig) => Promise<void> | void;
  onSessionExpired: (message?: string) => void;
  onGoExport: () => void;
}

export function OwnerDashboardView({
  couriers,
  records,
  slaConfig,
  dailySummary,
  lastSyncedAt,
  syncing = false,
  onRefresh,
  onSlaUpdated,
  onSessionExpired,
  onGoExport,
}: OwnerDashboardViewProps) {
  const [period, setPeriod] = useState<"today" | "2days" | "all">("today");
  const [selectedCourier, setSelectedCourier] = useState<string>("all");

  // Owner SLA Config editor draft overrides (falls back to live slaConfig prop)
  const [slaDraft, setSlaDraft] = useState<{
    clockInDeadline?: string;
    targetKeluar?: string;
    lateToleranceMinutes?: string;
    targetShiftHours?: string;
    ambangKepatuhan?: string;
    dailyRate?: string;
    onTimeIncentive?: string;
  }>({});
  const [savingSla, setSavingSla] = useState(false);
  const [slaMessage, setSlaMessage] = useState<string | null>(null);
  const [slaError, setSlaError] = useState<string | null>(null);

  const clockInDeadline =
    slaDraft.clockInDeadline ??
    slaConfig.clockInDeadline ??
    slaConfig.targetMasuk ??
    "08:00";
  const targetKeluar =
    slaDraft.targetKeluar ?? slaConfig.targetKeluar ?? "17:00";
  const lateToleranceMinutes =
    slaDraft.lateToleranceMinutes ??
    String(slaConfig.lateToleranceMinutes ?? slaConfig.toleransiMenit ?? 15);
  const targetShiftHours =
    slaDraft.targetShiftHours ?? String(slaConfig.targetShiftHours ?? 8);
  const ambangKepatuhan =
    slaDraft.ambangKepatuhan ?? String(slaConfig.ambangKepatuhan ?? 90);
  const dailyRate = slaDraft.dailyRate ?? String(slaConfig.dailyRate ?? 150000);
  const onTimeIncentive =
    slaDraft.onTimeIncentive ?? String(slaConfig.onTimeIncentive ?? 25000);

  const todayStr = getTodayYmdClient();
  const twoDaysAgoStr = getDaysAgoYmdClient(1);

  const filtered = records.filter((r) => {
    if (selectedCourier !== "all" && r.userId !== selectedCourier) return false;
    if (period === "today") return r.date === todayStr;
    if (period === "2days") return r.date >= twoDaysAgoStr;
    return true;
  });

  const activeCount = filtered.filter((r) => !r.clockOutAt).length;
  const completedCount = filtered.filter((r) => Boolean(r.clockOutAt)).length;
  const totalHours = filtered.reduce(
    (acc, r) => acc + (r.durationHours || 0),
    0,
  );
  const onTimeCount = filtered.filter((r) => r.slaStatus === "on_time").length;
  const lateCount = filtered.filter((r) => r.slaStatus === "late").length;
  const slaRate =
    filtered.length > 0
      ? Math.round((onTimeCount / filtered.length) * 100)
      : 100;
  const meetsSlaTarget = slaRate >= (slaConfig.ambangKepatuhan ?? 90);

  const recentDailySummaries = Object.values(dailySummary)
    .filter((sum) => {
      if (period === "today") return sum.date === todayStr;
      if (period === "2days") return sum.date >= twoDaysAgoStr;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  async function handleSaveSlaConfig(e: React.FormEvent) {
    e.preventDefault();
    setSlaMessage(null);
    setSlaError(null);

    const parsedTolerance = Number.parseInt(lateToleranceMinutes, 10);
    const parsedTargetHours = Number.parseFloat(targetShiftHours);
    const parsedAmbang = Number.parseFloat(ambangKepatuhan);
    const parsedDailyRate = Number.parseInt(dailyRate, 10);
    const parsedIncentive = Number.parseInt(onTimeIncentive, 10);

    if (
      !Number.isFinite(parsedTolerance) ||
      !Number.isFinite(parsedTargetHours) ||
      !Number.isFinite(parsedAmbang) ||
      !Number.isFinite(parsedDailyRate) ||
      !Number.isFinite(parsedIncentive)
    ) {
      setSlaError("Pastikan seluruh angka konfigurasi SLA diisi dengan benar.");
      return;
    }

    setSavingSla(true);
    try {
      const res = await kurirApi.updateSlaConfig({
        clockInDeadline,
        targetMasuk: clockInDeadline,
        targetKeluar,
        lateToleranceMinutes: parsedTolerance,
        toleransiMenit: parsedTolerance,
        targetShiftHours: parsedTargetHours,
        ambangKepatuhan: parsedAmbang,
        dailyRate: parsedDailyRate,
        onTimeIncentive: parsedIncentive,
      });
      await onSlaUpdated(res.slaConfig);
      setSlaDraft({});
      setSlaMessage("Konfigurasi SLA berhasil diperbarui di Firebase RTDB.");
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onSessionExpired(err instanceof Error ? err.message : undefined);
        return;
      }
      setSlaError(
        err instanceof Error ? err.message : "Gagal menyimpan konfigurasi SLA.",
      );
    } finally {
      setSavingSla(false);
    }
  }

  return (
    <div className="w-full px-4 lg:px-6 py-4 lg:py-6 space-y-5">
      {/* Period & SLA Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-surface-container-lowest p-4 rounded-2xl shadow-sm border border-surface-variant/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
              Monitoring Performa &amp; SLA Armada
            </p>
            <h2 className="font-headline font-bold text-base text-on-surface">
              {period === "today"
                ? `Hari Ini (${formatDateId(todayStr)})`
                : period === "2days"
                  ? "2 Hari Terakhir"
                  : "Semua Periode Tercatat"}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-surface-container-low p-1 gap-1">
            {(
              [
                { id: "today", label: "Hari Ini" },
                { id: "2days", label: "2 Hari" },
                { id: "all", label: "Semua" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPeriod(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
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
            className="h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
          >
            <option value="all">Semua Kurir ({couriers.length})</option>
            {couriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.employeeId})
              </option>
            ))}
          </select>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={syncing}
              aria-label="Sinkronkan Data Real-Time"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-primary ${syncing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">
                {lastSyncedAt ? formatTimeWib(lastSyncedAt) : "Sinkron"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onGoExport}
            className="hidden lg:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-primary-container hover:bg-primary text-white text-xs font-headline font-bold shadow-xs transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export &amp; Invoicing</span>
          </button>
        </div>
      </div>

      {/* KPI Bento Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface-container-lowest p-4 rounded-2xl shadow-sm border border-surface-variant/60 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-secondary">
              Aktif Shift
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-primary-container animate-pulse" />
          </div>
          <div className="flex items-baseline gap-1.5 my-1">
            <span className="text-2xl lg:text-3xl font-headline font-extrabold text-on-surface">
              {activeCount}
            </span>
            <span className="text-xs text-secondary">kurir</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary bg-primary-fixed/50 px-2 py-0.5 rounded w-fit">
            <Activity className="w-3 h-3" /> Sedang Bertugas
          </span>
        </div>

        <div className="bg-surface-container-lowest p-4 rounded-2xl shadow-sm border border-surface-variant/60 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-secondary">
              Clock-Out
            </span>
            <CheckCircle2 className="w-4 h-4 text-tertiary" />
          </div>
          <div className="flex items-baseline gap-1.5 my-1">
            <span className="text-2xl lg:text-3xl font-headline font-extrabold text-on-surface">
              {completedCount}
            </span>
            <span className="text-xs text-secondary">shift</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-on-tertiary-fixed-variant bg-tertiary-fixed/70 px-2 py-0.5 rounded w-fit">
            Selesai Tugas
          </span>
        </div>

        <div className="bg-surface-container-lowest p-4 rounded-2xl shadow-sm border border-surface-variant/60 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-secondary">
              SLA Compliance
            </span>
            <ShieldCheck className="w-4 h-4 text-primary-container" />
          </div>
          <div className="flex items-baseline gap-1.5 my-1">
            <span
              className={`text-2xl lg:text-3xl font-headline font-extrabold ${
                meetsSlaTarget ? "text-primary" : "text-tertiary"
              }`}
            >
              {slaRate}%
            </span>
            <span className="text-xs text-secondary">
              ({onTimeCount}/{filtered.length || 0})
            </span>
          </div>
          <span className="text-[10px] font-medium text-secondary">
            Batas: {slaConfig.clockInDeadline} (+
            {slaConfig.lateToleranceMinutes}m) • Target ≥
            {slaConfig.ambangKepatuhan ?? 90}%
          </span>
        </div>

        <div className="bg-surface-container-lowest p-4 rounded-2xl shadow-sm border border-surface-variant/60 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-secondary">
              Total Jam Kerja
            </span>
            <Clock className="w-4 h-4 text-secondary" />
          </div>
          <div className="flex items-baseline gap-1.5 my-1">
            <span className="text-2xl lg:text-3xl font-headline font-extrabold font-mono text-on-surface">
              {totalHours.toFixed(1)}
            </span>
            <span className="text-xs text-secondary">jam</span>
          </div>
          <span className="text-[10px] font-medium text-secondary">
            {lateCount > 0
              ? `${lateCount} keterlambatan SLA`
              : "0 keterlambatan SLA"}
          </span>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-4">
          {/* Desktop SLA & Attendance Performance Table */}
          <section className="hidden lg:block bg-surface-container-lowest rounded-2xl shadow-sm border border-surface-variant/60 overflow-hidden">
            <div className="px-4 py-3.5 border-b border-surface-variant/60 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                <h3 className="font-headline font-bold text-sm text-on-surface">
                  Performa Absensi &amp; SLA Kurir
                </h3>
              </div>
              <span className="text-[11px] font-medium text-secondary">
                {filtered.length} catatan ditampilkan
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low text-[11px] font-semibold uppercase tracking-wider text-secondary">
                    <th className="py-2.5 px-4">Kurir</th>
                    <th className="py-2.5 px-3">Tanggal</th>
                    <th className="py-2.5 px-3">Clock-In</th>
                    <th className="py-2.5 px-3">Clock-Out</th>
                    <th className="py-2.5 px-3">Durasi</th>
                    <th className="py-2.5 px-4">SLA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-variant/50 text-xs">
                  {filtered.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-8 text-center text-secondary"
                      >
                        Tidak ada catatan absensi pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((rec) => (
                      <tr
                        key={rec.id}
                        className="hover:bg-surface-container-low/60"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={rec.avatarUrl}
                              alt={rec.courierName}
                              className="w-9 h-9 rounded-full object-cover border border-surface-variant/70 bg-surface-container-low shrink-0"
                            />
                            <div>
                              <p className="font-semibold text-on-surface">
                                {rec.courierName}
                              </p>
                              <p className="text-[10px] font-mono text-secondary">
                                {rec.employeeId}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-secondary">
                          {formatDateId(rec.date)}
                        </td>
                        <td className="py-3 px-3 font-mono font-medium">
                          {formatTimeWib(rec.clockInAt)}
                        </td>
                        <td className="py-3 px-3 font-mono font-medium">
                          {rec.clockOutAt
                            ? formatTimeWib(rec.clockOutAt)
                            : "Aktif"}
                        </td>
                        <td className="py-3 px-3 font-mono">
                          {rec.durationHours != null
                            ? `${rec.durationHours}j`
                            : "-"}
                        </td>
                        <td className="py-3 px-4">
                          {rec.slaStatus === "on_time" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary-fixed text-on-primary-fixed-variant">
                              <CheckCircle2 className="w-3 h-3" /> On-Time
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-tertiary-fixed text-on-tertiary-fixed-variant">
                              <AlertTriangle className="w-3 h-3" /> +
                              {rec.lateMinutes}m
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Mobile Card Feed */}
          <section className="lg:hidden space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="font-headline font-bold text-sm text-on-surface">
                Log Absensi Kurir Terkini
              </h3>
              <button
                type="button"
                onClick={onGoExport}
                className="text-xs font-semibold text-primary-container hover:underline"
              >
                Export Laporan →
              </button>
            </div>
            {filtered.length === 0 ? (
              <div className="bg-surface-container-lowest rounded-2xl p-6 text-center text-xs text-secondary border border-surface-variant/60">
                Tidak ada catatan absensi pada filter ini.
              </div>
            ) : (
              filtered.map((rec) => (
                <div
                  key={rec.id}
                  className="bg-surface-container-lowest rounded-2xl p-3.5 shadow-sm border border-surface-variant/50 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={rec.clockInPhoto || rec.avatarUrl}
                        alt={rec.courierName}
                        className="w-11 h-11 rounded-xl object-cover bg-surface-container shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="font-headline font-bold text-sm text-on-surface truncate">
                            {rec.courierName}
                          </p>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-container text-secondary">
                            {rec.employeeId}
                          </span>
                        </div>
                        <p className="text-[11px] text-secondary mt-0.5">
                          {rec.status} •{" "}
                          <span className="font-mono font-semibold text-on-surface">
                            {rec.durationHours != null
                              ? `${rec.durationHours} Jam`
                              : "Live"}
                          </span>
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-1 rounded-full text-[10px] font-semibold shrink-0 ${
                        rec.slaStatus === "on_time"
                          ? "bg-primary-fixed text-on-primary-fixed-variant"
                          : "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                      }`}
                    >
                      {rec.slaStatus === "on_time"
                        ? "SLA OK"
                        : `Telat ${rec.lateMinutes}m`}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 bg-surface-container-low/80 rounded-xl p-2.5 text-[11px]">
                    <div>
                      <p className="text-[10px] text-secondary font-medium">
                        Clock-In: {formatTimeWib(rec.clockInAt)}
                      </p>
                      <p className="font-semibold text-on-surface truncate mt-0.5">
                        {rec.clockInAddress}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-secondary font-medium">
                        Clock-Out:{" "}
                        {rec.clockOutAt
                          ? formatTimeWib(rec.clockOutAt)
                          : "Aktif"}
                      </p>
                      <p className="font-semibold text-on-surface truncate mt-0.5">
                        {rec.clockOutAddress || "Sedang di rute"}
                      </p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </section>

          {/* Daily Summary History Card */}
          <section className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant/60 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-sm text-on-surface">
                Ringkasan Harian Armada
              </h3>
              <span className="text-[11px] text-secondary">
                Node dailySummary
              </span>
            </div>
            {recentDailySummaries.length === 0 ? (
              <p className="text-xs text-secondary py-2">
                Ringkasan harian akan muncul otomatis setelah ada absensi
                tercatat.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {recentDailySummaries.map((sum) => (
                  <div
                    key={sum.date}
                    className="rounded-xl bg-surface-container-low p-3 border border-surface-variant/50 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-on-surface">
                        {formatDateId(sum.date)}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-primary">
                        SLA {sum.slaRate}%
                      </span>
                    </div>
                    <p className="text-[11px] text-secondary">
                      Aktif:{" "}
                      <strong className="text-on-surface">
                        {sum.activeCount}
                      </strong>{" "}
                      • Selesai:{" "}
                      <strong className="text-on-surface">
                        {sum.completedCount}
                      </strong>{" "}
                      • Jam:{" "}
                      <strong className="font-mono text-on-surface">
                        {sum.totalHours}j
                      </strong>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Map, Live Fleet, and Owner-only SLA Config Editor */}
        <div className="lg:col-span-5 space-y-4">
          <MapClusterCard records={filtered} title="Live Geolocation Cluster" />

          <section className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant/60 space-y-3">
            <h3 className="font-headline font-bold text-sm text-on-surface">
              Status Armada Real-Time
            </h3>
            <div className="divide-y divide-surface-variant/50">
              {couriers.map((c) => {
                const st = c.activeShift?.status || "idle";
                return (
                  <div
                    key={c.id}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={c.avatarUrl}
                        alt={c.name}
                        className="w-9 h-9 rounded-full object-cover border border-surface-variant/70 bg-surface-container-low shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface truncate">
                          {c.name}
                        </p>
                        <p className="text-[10px] text-secondary flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {c.activeShift?.lastAddress || c.area}
                          </span>
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                        st === "working"
                          ? "bg-primary-fixed text-on-primary-fixed-variant"
                          : st === "completed"
                            ? "bg-surface-container text-on-surface"
                            : "bg-surface-container-low text-secondary"
                      }`}
                    >
                      {st === "working"
                        ? "Bertugas"
                        : st === "completed"
                          ? "Selesai"
                          : "Belum Absen"}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Owner-Only SLA Config Editor */}
          <section
            data-testid="sla-config-section"
            className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant/60 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-primary" />
                <h3 className="font-headline font-bold text-sm text-on-surface">
                  Pengaturan Konfigurasi SLA
                </h3>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant">
                Khusus Owner
              </span>
            </div>

            <form onSubmit={handleSaveSlaConfig} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="sla-clock-in-deadline"
                    className="text-[11px] font-medium text-secondary block mb-1"
                  >
                    Target Masuk (WIB)
                  </label>
                  <input
                    id="sla-clock-in-deadline"
                    name="clockInDeadline"
                    type="time"
                    required
                    value={clockInDeadline}
                    onChange={(e) =>
                      setSlaDraft((prev) => ({
                        ...prev,
                        clockInDeadline: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-mono font-semibold text-on-surface"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sla-target-keluar"
                    className="text-[11px] font-medium text-secondary block mb-1"
                  >
                    Target Keluar (WIB)
                  </label>
                  <input
                    id="sla-target-keluar"
                    name="targetKeluar"
                    type="time"
                    required
                    value={targetKeluar}
                    onChange={(e) =>
                      setSlaDraft((prev) => ({
                        ...prev,
                        targetKeluar: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-mono font-semibold text-on-surface"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sla-tolerance"
                    className="text-[11px] font-medium text-secondary block mb-1"
                  >
                    Toleransi (Menit)
                  </label>
                  <input
                    id="sla-tolerance"
                    name="lateToleranceMinutes"
                    type="number"
                    min={0}
                    max={180}
                    required
                    value={lateToleranceMinutes}
                    onChange={(e) =>
                      setSlaDraft((prev) => ({
                        ...prev,
                        lateToleranceMinutes: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-mono font-semibold text-on-surface"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sla-ambang"
                    className="text-[11px] font-medium text-secondary block mb-1"
                  >
                    Ambang Kepatuhan (%)
                  </label>
                  <input
                    id="sla-ambang"
                    name="ambangKepatuhan"
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={ambangKepatuhan}
                    onChange={(e) =>
                      setSlaDraft((prev) => ({
                        ...prev,
                        ambangKepatuhan: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-mono font-semibold text-on-surface"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sla-daily-rate"
                    className="text-[11px] font-medium text-secondary block mb-1"
                  >
                    Tarif Harian (IDR)
                  </label>
                  <input
                    id="sla-daily-rate"
                    name="dailyRate"
                    type="number"
                    min={0}
                    step={5000}
                    required
                    value={dailyRate}
                    onChange={(e) =>
                      setSlaDraft((prev) => ({
                        ...prev,
                        dailyRate: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-mono font-semibold text-on-surface"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sla-incentive"
                    className="text-[11px] font-medium text-secondary block mb-1"
                  >
                    Insentif SLA (IDR)
                  </label>
                  <input
                    id="sla-incentive"
                    name="onTimeIncentive"
                    type="number"
                    min={0}
                    step={5000}
                    required
                    value={onTimeIncentive}
                    onChange={(e) =>
                      setSlaDraft((prev) => ({
                        ...prev,
                        onTimeIncentive: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-mono font-semibold text-on-surface"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="sla-target-hours"
                  className="text-[11px] font-medium text-secondary block mb-1"
                >
                  Target Durasi Shift (Jam)
                </label>
                <input
                  id="sla-target-hours"
                  name="targetShiftHours"
                  type="number"
                  min={1}
                  max={24}
                  step={0.5}
                  required
                  value={targetShiftHours}
                  onChange={(e) =>
                    setSlaDraft((prev) => ({
                      ...prev,
                      targetShiftHours: e.target.value,
                    }))
                  }
                  className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-mono font-semibold text-on-surface"
                />
              </div>

              <p className="text-[10px] text-secondary">
                Estimasi per shift on-time:{" "}
                <strong className="font-mono text-primary">
                  {formatRupiah(
                    (Number.parseInt(dailyRate, 10) || 0) +
                      (Number.parseInt(onTimeIncentive, 10) || 0),
                  )}
                </strong>
                {slaConfig.diperbaruiPada
                  ? ` • Diperbarui ${formatTimeWib(slaConfig.diperbaruiPada)}`
                  : ""}
              </p>

              {slaError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700"
                >
                  {slaError}
                </div>
              )}

              {slaMessage && (
                <div
                  role="status"
                  data-testid="sla-save-success"
                  className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-800"
                >
                  {slaMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={savingSla}
                data-testid="save-sla-btn"
                className="w-full h-10 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingSla ? "Menyimpan..." : "Simpan Konfigurasi SLA"}
                </span>
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
