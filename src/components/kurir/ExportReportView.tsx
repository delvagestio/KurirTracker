"use client";

import { useState } from "react";
import {
  Download,
  Loader2,
  Printer,
  Receipt,
  SlidersHorizontal,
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
import type { CourierWithShift, EnrichedAttendanceRecord } from "@/types/kurir";

interface ExportReportViewProps {
  couriers: CourierWithShift[];
  records: EnrichedAttendanceRecord[];
  onSessionExpired: (message?: string) => void;
}

export function ExportReportView({
  couriers,
  records,
  onSessionExpired,
}: ExportReportViewProps) {
  const todayStr = getTodayYmdClient();
  const [intervalMode, setIntervalMode] = useState<"1d" | "2d" | "custom">(
    "2d",
  );
  const [startDate, setStartDate] = useState(getDaysAgoYmdClient(1));
  const [endDate, setEndDate] = useState(todayStr);
  const [courierId, setCourierId] = useState("all");
  const [activity, setActivity] = useState<"all" | "clock_in" | "clock_out">(
    "all",
  );
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  function handleIntervalChange(mode: "1d" | "2d" | "custom") {
    setIntervalMode(mode);
    if (mode === "1d") {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (mode === "2d") {
      setStartDate(getDaysAgoYmdClient(1));
      setEndDate(todayStr);
    }
  }

  const filtered = records.filter((r) => {
    if (courierId !== "all" && r.userId !== courierId) return false;
    if (startDate && r.date < startDate) return false;
    if (endDate && r.date > endDate) return false;
    if (activity === "clock_in" && (!r.clockInAt || r.clockOutAt)) return false;
    if (activity === "clock_out" && !r.clockOutAt) return false;
    return true;
  });

  const totalBilling = filtered.reduce((acc, r) => acc + r.dailyFee, 0);
  const totalHours = filtered.reduce(
    (acc, r) => acc + (r.durationHours || 0),
    0,
  );

  async function handleExportCsv() {
    setExportError(null);
    setExportingCsv(true);
    try {
      await kurirApi.downloadCsv({
        courierId,
        startDate,
        endDate,
        activity,
      });
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onSessionExpired(err instanceof Error ? err.message : undefined);
        return;
      }
      setExportError(
        err instanceof Error ? err.message : "Gagal mengunduh laporan CSV.",
      );
    } finally {
      setExportingCsv(false);
    }
  }

  return (
    <div className="w-full px-4 lg:px-6 py-4 lg:py-6 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
            Laporan Rekap Absensi &amp; Penagihan
          </p>
          <h2 className="font-headline font-bold text-lg text-on-surface">
            Export Data &amp; Invoicing
          </h2>
          <p className="text-xs text-secondary mt-0.5">
            Periode: {formatDateId(startDate)} – {formatDateId(endDate)}
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface w-fit">
          <span>{filtered.length} Entri</span>
          <span className="text-outline">•</span>
          <span className="font-mono text-primary">
            {totalHours.toFixed(1)} Jam Kerja
          </span>
        </div>
      </div>

      {/* Filter Card — hidden on PDF print */}
      <section className="rounded-2xl p-4 bg-surface-container-lowest shadow-sm border border-surface-variant/60 space-y-3.5 no-print">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-4 h-4 text-primary" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-secondary">
              Filter Periode &amp; Armada
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              handleIntervalChange("2d");
              setCourierId("all");
              setActivity("all");
              setExportError(null);
            }}
            className="text-xs font-semibold text-primary hover:underline"
          >
            Reset Filter
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-surface-container-low text-xs font-medium">
          {[
            { id: "1d", label: "Per Hari (1H)" },
            { id: "2d", label: "Per 2 Hari" },
            { id: "custom", label: "Custom" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() =>
                handleIntervalChange(tab.id as "1d" | "2d" | "custom")
              }
              className={`py-2 rounded-lg transition-all ${
                intervalMode === tab.id
                  ? "bg-primary-container text-white font-semibold shadow-xs"
                  : "text-secondary hover:text-on-surface"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div>
            <label
              htmlFor="export-start-date"
              className="text-[11px] font-medium text-secondary block mb-1"
            >
              Dari Tanggal
            </label>
            <input
              id="export-start-date"
              type="date"
              value={startDate}
              onChange={(e) => {
                setIntervalMode("custom");
                setStartDate(e.target.value);
              }}
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface"
            />
          </div>
          <div>
            <label
              htmlFor="export-end-date"
              className="text-[11px] font-medium text-secondary block mb-1"
            >
              Sampai Tanggal
            </label>
            <input
              id="export-end-date"
              type="date"
              value={endDate}
              onChange={(e) => {
                setIntervalMode("custom");
                setEndDate(e.target.value);
              }}
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface"
            />
          </div>
          <div>
            <label
              htmlFor="export-courier"
              className="text-[11px] font-medium text-secondary block mb-1"
            >
              Nama Kurir
            </label>
            <select
              id="export-courier"
              value={courierId}
              onChange={(e) => setCourierId(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface"
            >
              <option value="all">Semua ({couriers.length} Kurir)</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="export-activity"
              className="text-[11px] font-medium text-secondary block mb-1"
            >
              Aktivitas
            </label>
            <select
              id="export-activity"
              value={activity}
              onChange={(e) =>
                setActivity(e.target.value as "all" | "clock_in" | "clock_out")
              }
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface"
            >
              <option value="all">Semua (In &amp; Out)</option>
              <option value="clock_in">Sedang Aktif</option>
              <option value="clock_out">Selesai Clock-Out</option>
            </select>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-3">
          {filtered.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-2xl p-8 text-center text-xs text-secondary shadow-sm border border-surface-variant/60">
              Tidak ada data absensi pada rentang filter yang dipilih.
            </div>
          ) : (
            filtered.map((rec) => (
              <article
                key={rec.id}
                className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant/60 space-y-3 print-break-avoid"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-headline font-bold text-sm text-on-surface">
                        {rec.courierName}
                      </h4>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-container text-secondary">
                        {rec.employeeId}
                      </span>
                    </div>
                    <p className="text-[11px] text-secondary mt-0.5">
                      Shift: {formatDateId(rec.date)}
                    </p>
                  </div>
                  <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                    {rec.slaStatus === "on_time"
                      ? "SLA On-Time"
                      : `Telat ${rec.lateMinutes}m`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="bg-teal-50/70 p-2.5 rounded-xl flex items-center gap-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={rec.clockInPhoto || rec.avatarUrl}
                      alt="Selfie Clock-In"
                      className="w-10 h-10 rounded-lg object-cover shrink-0 bg-slate-900"
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-primary uppercase">
                        Clock-In • {formatTimeWib(rec.clockInAt)}
                      </p>
                      <p className="text-[11px] text-secondary truncate">
                        {rec.clockInAddress}
                      </p>
                    </div>
                  </div>
                  <div className="bg-amber-50/70 p-2.5 rounded-xl flex items-center gap-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={rec.clockOutPhoto || rec.avatarUrl}
                      alt="Selfie Clock-Out"
                      className="w-10 h-10 rounded-lg object-cover shrink-0 bg-slate-900"
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-amber-800 uppercase">
                        Clock-Out •{" "}
                        {rec.clockOutAt
                          ? formatTimeWib(rec.clockOutAt)
                          : "Belum"}
                      </p>
                      <p className="text-[11px] text-secondary truncate">
                        {rec.clockOutAddress || "Sedang aktif"}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="px-3 py-2 rounded-xl bg-surface-container-low flex items-center justify-between text-xs">
                  <span className="text-secondary">
                    Tarif Harian + Insentif SLA (
                    {rec.slaStatus === "on_time" ? "Ya" : "Tidak"})
                  </span>
                  <span className="font-mono font-bold text-primary">
                    {formatRupiah(rec.dailyFee)}
                  </span>
                </div>
              </article>
            ))
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <MapClusterCard
            records={filtered}
            title="Sebaran Titik GPS Laporan"
            compact
          />

          <section className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant/60 space-y-3 print-break-avoid">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-medium text-secondary">
                <Receipt className="w-4 h-4 text-primary" />
                <span>Total Estimasi Biaya ({filtered.length} Shift)</span>
              </div>
              <span className="text-base font-bold font-mono text-primary">
                {formatRupiah(totalBilling)}
              </span>
            </div>

            {exportError && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 no-print"
              >
                {exportError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                data-testid="print-pdf-btn"
                className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak PDF</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exportingCsv}
                data-testid="export-csv-btn"
                className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-primary-container hover:bg-primary text-white font-bold text-xs shadow-sm transition-colors disabled:opacity-60"
              >
                {exportingCsv ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{exportingCsv ? "Mengunduh..." : "Export CSV"}</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
