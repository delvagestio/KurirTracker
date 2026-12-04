"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  Loader2,
  Printer,
  Receipt,
  Route,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { MapClusterCard } from "@/components/kurir/MapClusterCard";
import {
  formatDistanceKm,
  formatDistanceMeters,
  isActiveOpenShiftOnWibDate,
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
  InvoiceRecord,
} from "@/types/kurir";

interface ExportReportViewProps {
  couriers: CourierWithShift[];
  records: EnrichedAttendanceRecord[];
  onBack?: () => void;
  onSessionExpired: (message?: string) => void;
}

function buildDefaultInvoiceNumber(todayYmd: string): string {
  const compact = todayYmd.replace(/-/g, "");
  return `INV-${compact}-001`;
}

export function ExportReportView({
  couriers,
  records: initialRecords,
  onBack,
  onSessionExpired,
}: ExportReportViewProps) {
  const todayStr = getTodayYmdClient();
  const [intervalMode, setIntervalMode] = useState<"1d" | "7d" | "custom">(
    "7d",
  );
  const [startDate, setStartDate] = useState(getDaysAgoYmdClient(6));
  const [endDate, setEndDate] = useState(todayStr);
  const [courierId, setCourierId] = useState("all");
  const [activity, setActivity] = useState<"all" | "clock_in" | "clock_out">(
    "all",
  );

  // Client Invoicing fields (tanpa Master Klien — cukup ketik Nama Perusahaan)
  const [clientName, setClientName] = useState("");
  const [clientAddress, setClientAddress] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState(() =>
    buildDefaultInvoiceNumber(todayStr),
  );
  const [invoiceNotes, setInvoiceNotes] = useState("");

  const [fetchedRecords, setFetchedRecords] =
    useState<EnrichedAttendanceRecord[]>(initialRecords);
  const [loadedFilterKey, setLoadedFilterKey] = useState<string | null>(null);
  const [savedInvoices, setSavedInvoices] = useState<InvoiceRecord[]>([]);
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [invoiceMessage, setInvoiceMessage] = useState<string | null>(null);
  const [selectedMapShiftId, setSelectedMapShiftId] = useState<string | null>(
    null,
  );
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const filterKey = `${startDate}:${endDate}:${courierId}:${activity}`;
  const loadingRecords = loadedFilterKey !== filterKey;

  // Muat data real dari API sesuai rentang tanggal filter (tidak terpotong cache 7 hari)
  useEffect(() => {
    let active = true;
    kurirApi
      .attendance({
        startDate,
        endDate,
        courierId: courierId === "all" ? undefined : courierId,
        activity,
        includePhotos: "false",
      })
      .then((res) => {
        if (!active) return;
        setFetchedRecords(res.records || []);
        setLoadedFilterKey(filterKey);
      })
      .catch((err) => {
        if (!active) return;
        if (isUnauthorizedError(err)) {
          onSessionExpired(err instanceof Error ? err.message : undefined);
          return;
        }
        setLoadedFilterKey(filterKey);
      });
    return () => {
      active = false;
    };
  }, [startDate, endDate, courierId, activity, filterKey, onSessionExpired]);

  useEffect(() => {
    let active = true;
    kurirApi
      .invoices()
      .then((res) => {
        if (active) setSavedInvoices(res.invoices || []);
      })
      .catch(() => {
        // Abaikan jika daftar riwayat invoice belum tersedia
      });
    return () => {
      active = false;
    };
  }, []);

  function handleIntervalChange(mode: "1d" | "7d" | "custom") {
    setIntervalMode(mode);
    if (mode === "1d") {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (mode === "7d") {
      setStartDate(getDaysAgoYmdClient(6));
      setEndDate(todayStr);
    }
  }

  const filtered = useMemo(
    () =>
      fetchedRecords.filter((r) => {
        if (courierId !== "all" && r.userId !== courierId) return false;
        if (startDate && r.date < startDate) return false;
        if (endDate && r.date > endDate) return false;
        if (activity === "clock_in" && (!r.clockInAt || r.clockOutAt))
          return false;
        if (activity === "clock_out" && !r.clockOutAt) return false;
        return true;
      }),
    [fetchedRecords, courierId, startDate, endDate, activity],
  );

  const totalBilling = filtered.reduce(
    (acc, r) => acc + (r.invoicingFee ?? r.dailyFee),
    0,
  );
  const totalHours = filtered.reduce(
    (acc, r) => acc + (r.durationHours || 0),
    0,
  );
  const totalDistanceMeters = filtered.reduce(
    (acc, r) => acc + (r.totalDistanceMeters ?? 0),
    0,
  );
  const totalCheckpoints = filtered.reduce(
    (acc, r) => acc + (r.checkpointCount ?? 0),
    0,
  );

  const selectedMapShift = useMemo(
    () => filtered.find((r) => r.id === selectedMapShiftId) ?? null,
    [filtered, selectedMapShiftId],
  );

  async function handleSaveInvoice() {
    setExportError(null);
    setInvoiceMessage(null);
    if (clientName.trim().length < 2) {
      setExportError("Masukkan Nama Perusahaan Klien minimal 2 karakter.");
      return;
    }
    if (invoiceNumber.trim().length < 3) {
      setExportError("Nomor Invoice minimal 3 karakter.");
      return;
    }

    setSavingInvoice(true);
    try {
      const res = await kurirApi.createInvoice({
        invoiceNumber: invoiceNumber.trim(),
        clientName: clientName.trim(),
        clientAddress: clientAddress.trim() || null,
        startDate,
        endDate,
        courierId,
        notes: invoiceNotes.trim() || null,
      });
      setSavedInvoices((prev) => [res.invoice, ...prev]);
      setInvoiceMessage(
        `Invoice ${res.invoice.invoiceNumber} untuk ${res.invoice.clientName} tersimpan.`,
      );
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onSessionExpired(err instanceof Error ? err.message : undefined);
        return;
      }
      setExportError(
        err instanceof Error ? err.message : "Gagal menyimpan invoice.",
      );
    } finally {
      setSavingInvoice(false);
    }
  }

  async function handleExportCsv() {
    setExportError(null);
    setExportingCsv(true);
    try {
      await kurirApi.downloadCsv({
        courierId,
        startDate,
        endDate,
        activity,
        clientName: clientName.trim() || undefined,
        invoiceNumber: invoiceNumber.trim() || undefined,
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
    <div data-testid="export-report-view" className="flex flex-col w-full pb-8">
      {/* Uniform Teal Hero Back-Header (Hidden on Print) */}
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white safe-top pb-10 rounded-b-[28px] shadow-md no-print">
        <div className="relative z-10 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Kembali ke Dashboard"
                data-testid="page-back-btn"
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-100/90">
                Tagihan Klien &amp; Lampiran Rute
              </p>
              <h1 className="font-headline font-bold text-lg text-white truncate">
                Export Data &amp; Invoicing
              </h1>
            </div>
          </div>
        </div>
      </section>

      <div className="px-4 -mt-5 print:mt-0 print:px-0 relative z-20 space-y-4">
        {/* Print-Only Formal Invoice Header */}
        <section className="hidden print:block border-b-2 border-slate-900 pb-4 space-y-2">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-headline font-extrabold text-slate-900">
                INVOICE JASA PENGIRIMAN KURIR
              </h1>
              <p className="text-xs text-slate-600">
                KurirTracker Operational Billing &amp; Route Activity Statement
              </p>
            </div>
            <div className="text-right text-xs">
              <p className="font-mono font-bold text-slate-900">
                {invoiceNumber || "INV-DRAFT"}
              </p>
              <p className="text-slate-600">Terbit: {formatDateId(todayStr)}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 pt-2 text-xs">
            <div>
              <p className="text-[10px] uppercase font-bold text-slate-500">
                Ditagihkan Kepada
              </p>
              <p className="font-bold text-sm text-slate-900">
                {clientName.trim() || "Perusahaan Klien"}
              </p>
              {clientAddress.trim() && (
                <p className="text-slate-600">{clientAddress}</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase font-bold text-slate-500">
                Periode Layanan
              </p>
              <p className="font-semibold text-slate-900">
                {formatDateId(startDate)} – {formatDateId(endDate)}
              </p>
              <p className="text-slate-600">
                {filtered.length} Shift · {totalCheckpoints} Checkpoint ·{" "}
                {formatDistanceKm(totalDistanceMeters)} km
              </p>
            </div>
          </div>
        </section>

        {/* Client Info Form (Hidden on Print) */}
        <section className="rounded-3xl p-4 bg-surface-container-lowest shadow-sm border border-surface-variant/60 space-y-3 no-print">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-primary" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-secondary">
              Identitas Invoice Klien
            </h2>
          </div>

          <div className="space-y-2.5">
            <div>
              <label
                htmlFor="invoice-client-name"
                className="text-[11px] font-semibold text-on-surface-variant block mb-1"
              >
                Nama Perusahaan Klien *
              </label>
              <input
                id="invoice-client-name"
                data-testid="invoice-client-name-input"
                type="text"
                maxLength={160}
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Contoh: PT Logistik Nusantara"
                className="w-full h-11 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="invoice-number"
                  className="text-[11px] font-semibold text-on-surface-variant block mb-1"
                >
                  Nomor Invoice *
                </label>
                <input
                  id="invoice-number"
                  data-testid="invoice-number-input"
                  type="text"
                  maxLength={64}
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-mono font-semibold text-on-surface"
                />
              </div>
              <div>
                <label
                  htmlFor="invoice-client-address"
                  className="text-[11px] font-semibold text-on-surface-variant block mb-1"
                >
                  Alamat Klien (Opsional)
                </label>
                <input
                  id="invoice-client-address"
                  type="text"
                  maxLength={200}
                  value={clientAddress}
                  onChange={(e) => setClientAddress(e.target.value)}
                  placeholder="Jakarta Selatan"
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="invoice-notes"
                className="text-[11px] font-semibold text-on-surface-variant block mb-1"
              >
                Catatan Tagihan (Opsional)
              </label>
              <input
                id="invoice-notes"
                type="text"
                maxLength={300}
                value={invoiceNotes}
                onChange={(e) => setInvoiceNotes(e.target.value)}
                placeholder="Misal: Pembayaran tempo 14 hari ke rekening operasional"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface"
              />
            </div>
          </div>
        </section>

        {/* Filter Card — hidden on PDF print */}
        <section className="rounded-3xl p-4 bg-surface-container-lowest shadow-sm border border-surface-variant/60 space-y-3 no-print">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-4 h-4 text-primary" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-secondary">
                Filter Periode &amp; Kurir
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                handleIntervalChange("7d");
                setCourierId("all");
                setActivity("all");
                setExportError(null);
              }}
              className="compact-chip text-xs font-semibold text-primary hover:underline"
            >
              Reset
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-surface-container-low text-xs font-medium">
            {[
              { id: "1d", label: "Hari Ini" },
              { id: "7d", label: "7 Hari" },
              { id: "custom", label: "Custom" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  handleIntervalChange(tab.id as "1d" | "7d" | "custom")
                }
                className={`compact-chip py-2 rounded-lg transition-all ${
                  intervalMode === tab.id
                    ? "bg-primary-container text-white font-semibold shadow-xs"
                    : "text-secondary hover:text-on-surface"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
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
                className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface"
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
                className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface"
              />
            </div>
            <div>
              <label
                htmlFor="export-courier"
                className="text-[11px] font-medium text-secondary block mb-1"
              >
                Kurir
              </label>
              <select
                id="export-courier"
                value={courierId}
                onChange={(e) => setCourierId(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface"
              >
                <option value="all">Semua ({couriers.length})</option>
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
                Status Shift
              </label>
              <select
                id="export-activity"
                value={activity}
                onChange={(e) =>
                  setActivity(
                    e.target.value as "all" | "clock_in" | "clock_out",
                  )
                }
                className="w-full h-10 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface"
              >
                <option value="all">Semua Shift</option>
                <option value="clock_in">Sedang Aktif</option>
                <option value="clock_out">Selesai Clock-Out</option>
              </select>
            </div>
          </div>
        </section>

        {/* Summary & Actions Card */}
        <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-sm border border-surface-variant/60 space-y-3 print-break-avoid">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-surface-container-low p-2.5">
              <p className="text-[10px] text-secondary">Shift / Jam</p>
              <p className="font-headline font-bold text-xs text-on-surface mt-0.5">
                {filtered.length} · {totalHours.toFixed(1)}j
              </p>
            </div>
            <div className="rounded-xl bg-surface-container-low p-2.5">
              <p className="text-[10px] text-secondary">Checkpoint</p>
              <p className="font-headline font-bold text-xs text-on-surface mt-0.5">
                {totalCheckpoints} titik
              </p>
            </div>
            <div className="rounded-xl bg-surface-container-low p-2.5">
              <p className="text-[10px] text-secondary">Total Jarak</p>
              <p className="font-mono font-bold text-xs text-primary mt-0.5">
                {formatDistanceKm(totalDistanceMeters)} km
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-surface-variant/60">
            <div className="flex items-center gap-1.5 text-xs font-medium text-secondary">
              <Receipt className="w-4 h-4 text-primary" />
              <span>Total Tagihan ({filtered.length} Shift)</span>
            </div>
            <span
              data-testid="invoice-total-amount"
              className="text-base font-bold font-mono text-primary"
            >
              {formatRupiah(totalBilling)}
            </span>
          </div>

          {invoiceNotes.trim() && (
            <p className="hidden print:block text-xs text-slate-700 border-t border-slate-200 pt-2">
              Catatan: {invoiceNotes}
            </p>
          )}

          {exportError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 no-print"
            >
              {exportError}
            </div>
          )}

          {invoiceMessage && (
            <div
              role="status"
              data-testid="invoice-save-success"
              className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2 no-print"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{invoiceMessage}</span>
            </div>
          )}

          <div className="space-y-2 no-print">
            <button
              type="button"
              onClick={handleSaveInvoice}
              disabled={savingInvoice}
              data-testid="save-invoice-btn"
              className="w-full min-h-11 rounded-xl bg-surface-container-low hover:bg-surface-container border border-primary/30 text-primary font-headline font-bold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
            >
              {savingInvoice ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {savingInvoice
                  ? "Menyimpan..."
                  : "Simpan Riwayat Invoice Klien"}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => window.print()}
                data-testid="print-pdf-btn"
                className="min-h-11 flex items-center justify-center gap-1.5 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak PDF</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exportingCsv}
                data-testid="export-csv-btn"
                className="min-h-11 flex items-center justify-center gap-1.5 px-3 rounded-xl bg-primary-container hover:bg-primary text-white font-bold text-xs shadow-sm transition-colors disabled:opacity-60"
              >
                {exportingCsv ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{exportingCsv ? "Mengunduh..." : "Export CSV"}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Real Leaflet Route Map */}
        <MapClusterCard
          records={filtered}
          routeLegs={selectedMapShift?.routeLegs ?? []}
          title={
            selectedMapShift
              ? `Peta Rute: ${selectedMapShift.courierName} (${formatDateId(selectedMapShift.date)})`
              : "Peta Rute & Sebaran Aktivitas"
          }
          compact
        />

        {/* Lampiran Aktivitas Harian, Rute & Jarak Tempuh */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="font-headline font-bold text-sm text-on-surface">
              Lampiran Aktivitas, Rute &amp; Jarak
            </h2>
            <span className="text-[11px] text-secondary">
              {loadingRecords ? "Memuat..." : `${filtered.length} shift`}
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-2xl p-8 text-center text-xs text-secondary shadow-xs border border-surface-variant/60">
              {loadingRecords
                ? "Memuat data aktivitas..."
                : "Tidak ada data aktivitas kurir pada rentang tanggal yang dipilih."}
            </div>
          ) : (
            filtered.map((rec) => {
              const legs = rec.routeLegs ?? [];
              const isMapFocused = selectedMapShiftId === rec.id;
              return (
                <article
                  key={rec.id}
                  className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-surface-variant/60 space-y-3 print-break-avoid"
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
                        {formatDateId(rec.date)} ·{" "}
                        {formatTimeWib(rec.clockInAt)} –{" "}
                        {rec.clockOutAt
                          ? formatTimeWib(rec.clockOutAt)
                          : isActiveOpenShiftOnWibDate(rec, todayStr)
                            ? "Aktif"
                            : "Tanpa Clock-Out"}
                      </p>
                    </div>
                    <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary shrink-0">
                      {rec.slaStatus === "on_time"
                        ? "SLA On-Time"
                        : `Telat ${rec.lateMinutes}m`}
                    </span>
                  </div>

                  {/* Urutan Rute & Jarak per Segmen */}
                  <div className="rounded-xl bg-surface-container-low/80 border border-surface-variant/60 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-on-surface inline-flex items-center gap-1.5">
                        <Route className="w-3.5 h-3.5 text-primary" />
                        Rute ({rec.checkpointCount ?? 0} CP)
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-primary">
                          {formatDistanceMeters(rec.totalDistanceMeters ?? 0)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedMapShiftId(isMapFocused ? null : rec.id)
                          }
                          className="compact-chip text-[10px] font-semibold text-primary hover:underline no-print"
                        >
                          {isMapFocused ? "Semua Peta" : "Lihat Peta"}
                        </button>
                      </div>
                    </div>

                    {legs.length > 0 ? (
                      <ol className="space-y-1.5 text-[11px]">
                        {legs.map((leg, idx) => (
                          <li
                            key={`${leg.type}-${idx}`}
                            className="flex items-start justify-between gap-2 bg-surface-container-lowest px-2.5 py-1.5 rounded-lg border border-surface-variant/40"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-primary mr-1">
                                {leg.type === "clock_in"
                                  ? "IN"
                                  : leg.type === "clock_out"
                                    ? "OUT"
                                    : `CP#${leg.sequence}`}
                              </span>
                              <span className="text-on-surface font-medium">
                                {leg.label}
                              </span>
                              <span className="block text-[10px] text-secondary font-mono">
                                {formatTimeWib(leg.time)}
                              </span>
                            </div>
                            <div className="text-right font-mono text-[10px] shrink-0">
                              {leg.type === "clock_in" ? (
                                <span className="text-secondary">Start</span>
                              ) : (
                                <>
                                  <span className="font-bold text-on-surface block">
                                    +
                                    {formatDistanceMeters(
                                      leg.distanceFromPrevMeters,
                                    )}
                                  </span>
                                  <span className="text-secondary">
                                    {leg.distanceMethod === "road"
                                      ? "Jalan"
                                      : "GPS"}
                                  </span>
                                </>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="text-[11px] text-secondary">
                        IN: {rec.clockInAddress}
                        {rec.clockOutAddress
                          ? ` → OUT: ${rec.clockOutAddress}`
                          : isActiveOpenShiftOnWibDate(rec, todayStr)
                            ? " (Sedang aktif)"
                            : " (Tanpa Clock-Out)"}
                      </p>
                    )}
                  </div>

                  <div className="px-3 py-2 rounded-xl bg-surface-container-low flex items-center justify-between text-xs">
                    <span className="text-secondary">
                      Tarif Invoicing + Insentif SLA (
                      {rec.slaStatus === "on_time" ? "Ya" : "Tidak"})
                    </span>
                    <span className="font-mono font-bold text-primary">
                      {formatRupiah(rec.invoicingFee ?? rec.dailyFee)}
                    </span>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* Saved Invoice History (Hidden on Print) */}
        {savedInvoices.length > 0 && (
          <section className="bg-surface-container-lowest rounded-3xl p-4 shadow-xs border border-surface-variant/60 space-y-2.5 no-print">
            <h3 className="font-headline font-bold text-sm text-on-surface">
              Riwayat Invoice Tersimpan ({savedInvoices.length})
            </h3>
            <div className="divide-y divide-surface-variant/60">
              {savedInvoices.slice(0, 6).map((inv) => (
                <div
                  key={inv.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-on-surface truncate">
                      {inv.clientName}
                    </p>
                    <p className="text-[10px] font-mono text-secondary">
                      {inv.invoiceNumber} · {formatDateId(inv.startDate)} –{" "}
                      {formatDateId(inv.endDate)}
                    </p>
                    <p className="text-[10px] text-secondary">
                      {inv.totalShifts} shift · {inv.totalCheckpoints} CP ·{" "}
                      {formatDistanceKm(inv.totalDistanceMeters)} km
                    </p>
                  </div>
                  <span className="font-mono font-bold text-primary shrink-0">
                    {formatRupiah(inv.totalAmount)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
