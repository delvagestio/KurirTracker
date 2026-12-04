"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MapPin,
  MapPinCheck,
  Navigation,
  RefreshCw,
  Route,
  SlidersHorizontal,
} from "lucide-react";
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
import type {
  CheckpointLogRecord,
  CourierWithShift,
  EnrichedAttendanceRecord,
} from "@/types/kurir";

const RouteLeafletMap = dynamic(
  () => import("@/components/kurir/RouteLeafletMap"),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full bg-slate-100 animate-pulse flex items-center justify-center text-xs text-secondary">
        Memuat peta live interaktif...
      </div>
    ),
  },
);

interface OwnerRouteMonitorViewProps {
  couriers: CourierWithShift[];
  onBack: () => void;
}

export function OwnerRouteMonitorView({
  couriers,
  onBack,
}: OwnerRouteMonitorViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getTodayYmdClient(),
  );
  const [courierId, setCourierId] = useState<string>("all");
  const [records, setRecords] = useState<EnrichedAttendanceRecord[]>([]);
  const [checkpoints, setCheckpoints] = useState<CheckpointLogRecord[]>([]);
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [photoDetailCache, setPhotoDetailCache] = useState<
    Record<
      string,
      { clockInPhoto?: string | null; clockOutPhoto?: string | null }
    >
  >({});
  const [photoModal, setPhotoModal] = useState<{
    open: boolean;
    src: string | null;
    title: string;
    subtitle: string;
    loading: boolean;
    error: string | null;
  }>({
    open: false,
    src: null,
    title: "",
    subtitle: "",
    loading: false,
    error: null,
  });

  async function openShiftPhotoPreview(
    shift: EnrichedAttendanceRecord,
    kind: "clock-in" | "clock-out",
  ) {
    const title = `${kind === "clock-in" ? "Foto Clock-In" : "Foto Clock-Out"} — ${shift.courierName}`;
    const subtitle = `${formatDateId(shift.date)} · ${formatTimeWib(kind === "clock-in" ? shift.clockInAt : shift.clockOutAt)}`;
    const cached = photoDetailCache[shift.id];
    const directSrc =
      kind === "clock-in"
        ? cached?.clockInPhoto || shift.clockInPhoto
        : cached?.clockOutPhoto || shift.clockOutPhoto;

    if (directSrc) {
      setPhotoModal({
        open: true,
        src: directSrc,
        title,
        subtitle,
        loading: false,
        error: null,
      });
      return;
    }

    setPhotoModal({
      open: true,
      src: null,
      title,
      subtitle,
      loading: true,
      error: null,
    });
    try {
      const detail = await kurirApi.attendanceDetail(shift.id);
      const nextCache = {
        clockInPhoto: detail.record.clockInPhoto ?? null,
        clockOutPhoto: detail.record.clockOutPhoto ?? null,
      };
      setPhotoDetailCache((prev) => ({ ...prev, [shift.id]: nextCache }));
      const resolved =
        kind === "clock-in" ? nextCache.clockInPhoto : nextCache.clockOutPhoto;
      setPhotoModal({
        open: true,
        src: resolved,
        title,
        subtitle,
        loading: false,
        error: resolved ? null : "Foto verifikasi tidak tersedia.",
      });
    } catch (err) {
      setPhotoModal({
        open: true,
        src: null,
        title,
        subtitle,
        loading: false,
        error: err instanceof Error ? err.message : "Gagal memuat foto.",
      });
    }
  }

  const requestKey = `${selectedDate}:${courierId}:${refreshTick}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    Promise.all([
      kurirApi.attendance({
        startDate: selectedDate,
        endDate: selectedDate,
        courierId: courierId === "all" ? undefined : courierId,
        includePhotos: "false",
      }),
      kurirApi.checkpointLogs({
        date: selectedDate,
        courierId: courierId === "all" ? undefined : courierId,
      }),
    ])
      .then(([attRes, cpRes]) => {
        if (!active) return;
        const nextRecs = attRes.records || [];
        setRecords(nextRecs);
        setCheckpoints(cpRes.records || []);
        setSelectedShiftId((prev) =>
          prev && nextRecs.some((r) => r.id === prev) ? prev : null,
        );
        setLoadedKey(requestKey);
      })
      .catch(() => {
        if (!active) return;
        setRecords([]);
        setCheckpoints([]);
        setLoadedKey(requestKey);
      });
    return () => {
      active = false;
    };
  }, [selectedDate, courierId, requestKey]);

  // Auto-refresh posisi & rute live setiap 15 detik saat layar aktif
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setRefreshTick((t) => t + 1);
      }
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  const selectedShift = useMemo(
    () => records.find((r) => r.id === selectedShiftId) ?? null,
    [records, selectedShiftId],
  );

  const totalDistanceMeters = useMemo(
    () => records.reduce((s, r) => s + (r.totalDistanceMeters ?? 0), 0),
    [records],
  );

  const activeShiftCount = useMemo(
    () =>
      records.filter((r) => isActiveOpenShiftOnWibDate(r, getTodayYmdClient()))
        .length,
    [records],
  );

  const visibleCheckpoints = useMemo(() => {
    if (!selectedShift) return checkpoints;
    return checkpoints.filter(
      (cp) =>
        cp.attendanceId === selectedShift.id ||
        (!cp.attendanceId && cp.userId === selectedShift.userId),
    );
  }, [checkpoints, selectedShift]);

  const hasMapPoints =
    (selectedShift?.routeLegs?.length ?? 0) > 0 || records.length > 0;

  return (
    <div
      data-testid="owner-route-monitor-view"
      className="relative w-full h-dvh overflow-hidden bg-slate-100 flex flex-col"
    >
      {/* Fullscreen Interactive Leaflet Map Layer */}
      <div className="absolute inset-0 z-0" data-testid="live-map-canvas">
        {hasMapPoints ? (
          <RouteLeafletMap
            routeLegs={selectedShift?.routeLegs ?? []}
            records={selectedShift ? [] : records}
            heightClassName="h-full"
            fitPaddingTop={showFilters ? 220 : 155}
            fitPaddingBottom={sheetExpanded ? 360 : 155}
            zoomControlPosition="bottomright"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 px-8 text-center bg-gradient-to-b from-teal-50/70 via-slate-100 to-slate-200/70">
            <div className="w-14 h-14 rounded-2xl bg-white shadow-sm border border-teal-900/10 text-primary flex items-center justify-center">
              <Navigation className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="font-headline font-bold text-sm text-on-surface">
                {loading
                  ? "Memuat peta live..."
                  : "Belum Ada Rute GPS Tercatat"}
              </p>
              <p className="text-xs text-secondary max-w-[260px]">
                Titik lokasi dan garis rute akan tampil otomatis begitu kurir
                melakukan Clock-In atau merekam Checkpoint pada{" "}
                {formatDateId(selectedDate)}.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Floating Deep-Teal Top Overlay Header (Seragam dengan Tema KurirTracker) */}
      <div className="relative z-20 pointer-events-none safe-top px-3 pt-3 space-y-2">
        <div className="pointer-events-auto rounded-2xl bg-gradient-to-r from-[#094C46]/95 via-[#0F766E]/95 to-[#0D6B63]/95 backdrop-blur-md text-white px-3 py-2.5 shadow-[0_10px_28px_rgba(9,76,70,0.28)] border border-white/15">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBack}
                aria-label="Kembali ke Dashboard"
                data-testid="page-back-btn"
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shrink-0 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse shrink-0"
                  />
                  <h1 className="font-headline font-bold text-[15px] leading-tight text-white truncate">
                    Peta Live &amp; Rute Kurir
                  </h1>
                </div>
                <p className="text-[11px] text-teal-100/90 truncate mt-0.5">
                  {formatDateId(selectedDate)} · {activeShiftCount} aktif ·{" "}
                  {formatDistanceMeters(totalDistanceMeters)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                aria-label="Filter Tanggal dan Kurir"
                aria-expanded={showFilters}
                data-testid="live-map-filter-toggle"
                className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors ${
                  showFilters
                    ? "bg-white text-primary border-white"
                    : "bg-white/15 hover:bg-white/25 border-white/20 text-white"
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRefreshTick((t) => t + 1)}
                disabled={loading}
                aria-label="Muat Ulang Peta Live"
                data-testid="live-map-refresh-btn"
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center transition-colors disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {/* Expandable Filter Panel */}
          {showFilters && (
            <div className="mt-2.5 pt-2.5 border-t border-white/15 grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="route-date"
                  className="text-[10px] font-semibold uppercase tracking-wide text-teal-100/90 block mb-1"
                >
                  Tanggal
                </label>
                <input
                  id="route-date"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl bg-white/95 text-on-surface text-xs font-semibold border border-white/30"
                />
              </div>
              <div>
                <label
                  htmlFor="route-courier"
                  className="text-[10px] font-semibold uppercase tracking-wide text-teal-100/90 block mb-1"
                >
                  Kurir
                </label>
                <select
                  id="route-courier"
                  value={courierId}
                  onChange={(e) => setCourierId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl bg-white/95 text-on-surface text-xs font-semibold border border-white/30"
                >
                  <option value="all">Semua Kurir</option>
                  {couriers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Floating Quick Shift Focus Chips */}
        {records.length > 0 && (
          <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedShiftId(null)}
              className={`compact-chip px-3 py-1.5 rounded-full text-[11px] font-semibold shadow-sm border shrink-0 transition-all ${
                selectedShiftId === null
                  ? "bg-[#0F766E] text-white border-teal-900/20"
                  : "bg-white/95 text-on-surface border-slate-200/90 backdrop-blur-sm"
              }`}
            >
              Semua ({records.length})
            </button>
            {records.map((rec) => {
              const active = selectedShiftId === rec.id;
              return (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => setSelectedShiftId(active ? null : rec.id)}
                  className={`compact-chip inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold shadow-sm border shrink-0 transition-all ${
                    active
                      ? "bg-[#0F766E] text-white border-teal-900/20"
                      : "bg-white/95 text-on-surface border-slate-200/90 backdrop-blur-sm"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full ${
                      rec.clockOutAt
                        ? "bg-amber-500"
                        : active
                          ? "bg-emerald-300"
                          : "bg-emerald-500"
                    }`}
                  />
                  <span>{rec.courierName}</span>
                  <span className={active ? "text-teal-100" : "text-secondary"}>
                    {formatDistanceMeters(rec.totalDistanceMeters ?? 0)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Spacer pushes Floating Bottom Drawer to bottom */}
      <div className="flex-1 pointer-events-none" />

      {/* Floating Legend + Collapsible Bottom Sheet Drawer */}
      <div className="relative z-20 pointer-events-none px-3 pb-3 space-y-2">
        {/* Compact Legend Pill */}
        <div className="pointer-events-auto inline-flex items-center gap-3 px-3 py-1.5 rounded-full bg-white/92 backdrop-blur-md shadow-sm border border-teal-950/10 text-[10.5px] font-semibold text-on-surface">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0f766e]" />
            Masuk
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0284c7]" />
            Checkpoint
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#d97706]" />
            Pulang
          </span>
        </div>

        {/* Collapsible Bottom Drawer */}
        <section
          data-testid="live-map-bottom-sheet"
          className="pointer-events-auto rounded-[24px] bg-surface-container-lowest/96 backdrop-blur-md shadow-[0_-8px_28px_rgba(9,76,70,0.16)] border border-teal-950/10 overflow-hidden flex flex-col"
        >
          <button
            type="button"
            onClick={() => setSheetExpanded((v) => !v)}
            data-testid="live-map-sheet-toggle"
            aria-expanded={sheetExpanded}
            className="w-full px-4 pt-2.5 pb-3 text-left space-y-2 hover:bg-surface-container-low/50 transition-colors"
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto" />
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-headline font-bold text-xs text-on-surface flex items-center gap-1.5 truncate">
                  <MapPinCheck className="w-4 h-4 text-primary shrink-0" />
                  <span className="truncate">
                    {selectedShift
                      ? `Rute ${selectedShift.courierName}`
                      : `Log Checkpoint & Rute (${visibleCheckpoints.length})`}
                  </span>
                </p>
                <p className="text-[11px] text-secondary mt-0.5">
                  {records.length} shift · {visibleCheckpoints.length}{" "}
                  checkpoint ·{" "}
                  <span className="font-mono font-bold text-primary">
                    {formatDistanceMeters(
                      selectedShift
                        ? (selectedShift.totalDistanceMeters ?? 0)
                        : totalDistanceMeters,
                    )}
                  </span>
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-primary-fixed/70 text-primary text-[11px] font-semibold shrink-0">
                <span>{sheetExpanded ? "Tutup" : "Detail"}</span>
                {sheetExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
              </span>
            </div>
          </button>

          {sheetExpanded && (
            <div className="border-t border-surface-variant/60 max-h-[52dvh] overflow-y-auto px-4 py-3 space-y-3">
              {/* Ringkasan Rute Shift Terpilih bila ada */}
              {selectedShift && (
                <div className="rounded-2xl bg-surface-container-low/80 border border-surface-variant/60 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-headline font-bold text-on-surface flex items-center gap-1.5">
                      <Route className="w-3.5 h-3.5 text-primary" />
                      <span>
                        Urutan Rute Shift ({selectedShift.courierName})
                      </span>
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          openShiftPhotoPreview(selectedShift, "clock-in")
                        }
                        className="compact-chip inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-surface-variant text-[10px] font-semibold text-primary hover:bg-primary-fixed/40"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Foto In</span>
                      </button>
                      {selectedShift.clockOutAt && (
                        <button
                          type="button"
                          onClick={() =>
                            openShiftPhotoPreview(selectedShift, "clock-out")
                          }
                          className="compact-chip inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-surface-variant text-[10px] font-semibold text-amber-800 hover:bg-amber-50"
                        >
                          <Camera className="w-3 h-3" />
                          <span>Foto Out</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {(selectedShift.routeLegs?.length ?? 0) > 0 && (
                    <ol className="space-y-1.5 text-[11px]">
                      {selectedShift.routeLegs?.map((leg, idx) => (
                        <li
                          key={`${leg.type}-${idx}`}
                          className="flex items-center justify-between gap-2 bg-surface-container-lowest px-2.5 py-1.5 rounded-xl border border-surface-variant/40"
                        >
                          <span className="truncate text-on-surface">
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
                  )}
                </div>
              )}

              {/* Daftar Log Checkpoint */}
              {loading ? (
                <p className="text-xs text-secondary py-6 text-center">
                  Memuat log checkpoint...
                </p>
              ) : visibleCheckpoints.length === 0 ? (
                <p className="text-xs text-secondary py-5 text-center">
                  Belum ada checkpoint direkam pada pilihan ini.
                </p>
              ) : (
                <div className="divide-y divide-surface-variant/60">
                  {visibleCheckpoints.map((cp) => (
                    <div
                      key={cp.id}
                      className="py-3 first:pt-0 flex items-start gap-3"
                    >
                      {cp.photoDataUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoModal({
                              open: true,
                              src: cp.photoDataUrl!,
                              title: `Foto Checkpoint ${cp.sequence ? `CP#${cp.sequence} ` : ""}${cp.locationLabel}`,
                              subtitle: `${cp.courierName} · ${formatDateId(cp.date)} ${formatTimeWib(cp.waktu)}`,
                              loading: false,
                              error: null,
                            })
                          }
                          aria-label={`Perbesar foto checkpoint ${cp.locationLabel}`}
                          className="w-14 h-14 rounded-xl overflow-hidden border border-surface-variant hover:border-primary/60 shrink-0 bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={cp.photoDataUrl}
                            alt={cp.locationLabel}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="w-14 h-14 rounded-xl bg-surface-container-low border border-surface-variant flex items-center justify-center text-secondary shrink-0">
                          <MapPinCheck className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-on-surface truncate">
                            {cp.sequence ? `CP#${cp.sequence} · ` : ""}
                            {cp.locationLabel}
                          </p>
                          <span className="text-[10px] font-mono text-secondary shrink-0">
                            {formatTimeWib(cp.waktu)}
                          </span>
                        </div>
                        <p className="text-[11px] text-secondary truncate">
                          {cp.courierName}
                        </p>
                        <p className="text-[10px] font-semibold text-primary flex items-center gap-1">
                          <Route className="w-3 h-3 shrink-0" />
                          <span>
                            +
                            {formatDistanceMeters(
                              cp.distanceFromPrevMeters ?? 0,
                            )}{" "}
                            · Total{" "}
                            {formatDistanceMeters(
                              cp.cumulativeDistanceMeters ?? 0,
                            )}{" "}
                            ({cp.distanceMethod === "road" ? "Jalan" : "GPS"})
                          </span>
                        </p>
                        <a
                          href={`https://www.google.com/maps?q=${cp.lat},${cp.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="compact-chip inline-flex items-center gap-1 text-[10px] font-mono text-primary hover:underline"
                        >
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span>{formatCoordPair(cp.lat, cp.lng)}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        {cp.note && (
                          <p className="text-[11px] text-on-surface-variant">
                            {cp.note}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <PhotoPreviewModal
        open={photoModal.open}
        src={photoModal.src}
        title={photoModal.title}
        subtitle={photoModal.subtitle}
        loading={photoModal.loading}
        error={photoModal.error}
        onClose={() => setPhotoModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
