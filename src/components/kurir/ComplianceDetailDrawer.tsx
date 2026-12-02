"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileCheck2,
  MapPin,
  Phone,
  Truck,
  X,
} from "lucide-react";
import {
  ComplianceStatusBadge,
  LocationStatusBadge,
} from "@/components/kurir/ComplianceStatusBadge";
import {
  COMPLIANCE_STATUS_META,
  formatLeaveKind,
} from "@/lib/compliance-ui";
import { formatDateId, formatTimeWib } from "@/lib/kurir-client-api";
import type { ComplianceBoardItem } from "@/types/compliance";

type DetailTab = "all" | "schedule" | "attendance" | "leave";

interface ComplianceDetailDrawerProps {
  item: ComplianceBoardItem;
  currentIndex?: number;
  totalItems?: number;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  onClose: () => void;
}

function addMinutesToHm(timeHm: string, addMinutes: number): string {
  const [hStr, mStr] = timeHm.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return timeHm;
  const total = h * 60 + m + addMinutes;
  const nextH = Math.floor(total / 60) % 24;
  const nextM = total % 60;
  return `${String(nextH).padStart(2, "0")}:${String(nextM).padStart(2, "0")}`;
}

export function ComplianceDetailDrawer({
  item,
  currentIndex,
  totalItems,
  onNavigatePrev,
  onNavigateNext,
  onClose,
}: ComplianceDetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>("all");
  const meta = COMPLIANCE_STATUS_META[item.status];
  const mapsUrl = item.attendance
    ? `https://www.google.com/maps?q=${item.attendance.clockInLat},${item.attendance.clockInLng}`
    : null;

  const showSchedule = activeTab === "all" || activeTab === "schedule";
  const showAttendance = activeTab === "all" || activeTab === "attendance";
  const showLeave = activeTab === "all" || activeTab === "leave";

  const tabs: Array<{ id: DetailTab; label: string; hasData: boolean }> = [
    { id: "all", label: "Ringkasan", hasData: true },
    { id: "schedule", label: "Jadwal", hasData: Boolean(item.schedule) },
    { id: "attendance", label: "Absensi", hasData: Boolean(item.attendance) },
    { id: "leave", label: "Izin", hasData: Boolean(item.leave) },
  ];

  const hasPrev =
    typeof currentIndex === "number" && currentIndex > 0 && Boolean(onNavigatePrev);
  const hasNext =
    typeof currentIndex === "number" &&
    typeof totalItems === "number" &&
    currentIndex < totalItems - 1 &&
    Boolean(onNavigateNext);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail kesesuaian ${item.courierName}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-surface-container-lowest h-full overflow-y-auto shadow-2xl border-l border-surface-variant/60 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="sticky top-0 z-10 bg-surface-container-lowest/95 backdrop-blur-md border-b border-surface-variant/60 px-5 pt-4 pb-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.avatarUrl}
                alt={item.courierName}
                className="w-10 h-10 rounded-full object-cover border border-surface-variant shrink-0"
              />
              <div className="min-w-0">
                <h3 className="font-headline font-bold text-base text-on-surface truncate">
                  {item.courierName}
                </h3>
                <p className="text-xs text-secondary truncate">
                  {item.employeeId} · {item.area}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Detail Kurir"
              className="w-9 h-9 rounded-xl bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-secondary hover:text-on-surface transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Section Filter Tabs */}
          <div
            role="tablist"
            aria-label="Bagian detail kurir"
            className="grid grid-cols-4 gap-1 bg-surface-container-low p-1 rounded-xl"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                    selected
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id !== "all" && tab.hasData && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        selected ? "bg-white" : "bg-primary"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Drawer Body */}
        <div className="p-5 space-y-4 flex-1">
          {/* Status Reason Banner */}
          <div className={`p-4 rounded-2xl border ${meta.cardAccentClass}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                Status Kesesuaian
              </span>
              <ComplianceStatusBadge status={item.status} size="md" />
            </div>
            <p className="text-xs text-on-surface mt-2.5 leading-relaxed">
              {item.statusReason}
            </p>
            <div className="mt-3 pt-3 border-t border-black/5 flex flex-wrap gap-3 text-[11px] text-secondary">
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3.5 h-3.5" />
                {item.phone}
              </span>
              <span className="inline-flex items-center gap-1">
                <Truck className="w-3.5 h-3.5" />
                {item.vehicle}
              </span>
            </div>
          </div>

          {/* Schedule vs Actual Comparison Bar (when both schedule and attendance exist) */}
          {activeTab === "all" && item.schedule && item.attendance && (
            <div className="p-3.5 rounded-2xl bg-surface-container-low/80 border border-surface-variant/60 grid grid-cols-2 gap-2 text-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase text-secondary flex items-center gap-1">
                  <Clock className="w-3 h-3 text-primary" />
                  Batas Toleransi
                </p>
                <p className="font-semibold text-on-surface mt-0.5">
                  {addMinutesToHm(
                    item.schedule.startTime,
                    item.schedule.toleranceMinutes,
                  )}{" "}
                  WIB
                </p>
                <p className="text-[10px] text-secondary">
                  Jadwal {item.schedule.startTime} (+{item.schedule.toleranceMinutes}m)
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-secondary">
                  Aktual Clock-In
                </p>
                <p
                  className={`font-semibold mt-0.5 ${
                    item.attendance.lateMinutes > 0
                      ? "text-amber-700"
                      : "text-emerald-700"
                  }`}
                >
                  {formatTimeWib(item.attendance.clockInAt)}
                </p>
                <p className="text-[10px] text-secondary">
                  {item.attendance.lateMinutes > 0
                    ? `Terlambat ${item.attendance.lateMinutes} menit`
                    : "Tepat waktu"}
                </p>
              </div>
            </div>
          )}

          {/* Jadwal Shift Card */}
          {showSchedule && (
            <div className="p-4 rounded-2xl bg-surface-container-low/60 border border-surface-variant/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-on-surface">
                  <CalendarClock className="w-4 h-4 text-primary" />
                  <span>Jadwal Shift ({formatDateId(item.date)})</span>
                </div>
                {item.schedule && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-container-lowest border border-surface-variant text-secondary">
                    ID: {item.schedule.id}
                  </span>
                )}
              </div>
              {item.schedule ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-secondary">Jam Shift</span>
                    <span className="font-semibold text-on-surface">
                      {item.schedule.startTime} – {item.schedule.endTime} WIB
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-secondary">Toleransi Keterlambatan</span>
                    <span className="font-semibold text-on-surface">
                      {item.schedule.toleranceMinutes} menit (maks.{" "}
                      {addMinutesToHm(
                        item.schedule.startTime,
                        item.schedule.toleranceMinutes,
                      )}{" "}
                      WIB)
                    </span>
                  </div>
                  {item.schedule.note && (
                    <div className="pt-1.5 border-t border-surface-variant/50">
                      <p className="text-[11px] text-secondary">Catatan Owner:</p>
                      <p className="text-xs text-on-surface mt-0.5">
                        {item.schedule.note}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-secondary">
                  Tidak ada jadwal shift yang ditetapkan untuk kurir ini pada{" "}
                  {formatDateId(item.date)}.
                </p>
              )}
            </div>
          )}

          {/* Catatan Absensi Card */}
          {showAttendance && (
            <div className="p-4 rounded-2xl bg-surface-container-low/60 border border-surface-variant/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-on-surface">
                  <MapPin className="w-4 h-4 text-primary" />
                  <span>Catatan Absensi</span>
                </div>
                {item.attendance && (
                  <LocationStatusBadge
                    status={item.attendance.locationStatus}
                    size="xs"
                  />
                )}
              </div>

              {item.attendance ? (
                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant/50">
                      <p className="text-[10px] font-semibold uppercase text-secondary">
                        Clock-In
                      </p>
                      <p className="font-semibold text-on-surface mt-0.5">
                        {formatTimeWib(item.attendance.clockInAt)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant/50">
                      <p className="text-[10px] font-semibold uppercase text-secondary">
                        Clock-Out
                      </p>
                      <p className="font-semibold text-on-surface mt-0.5">
                        {item.attendance.clockOutAt
                          ? formatTimeWib(item.attendance.clockOutAt)
                          : "Belum clock-out"}
                      </p>
                    </div>
                  </div>

                  {item.attendance.durationHours !== null && (
                    <div className="flex justify-between text-xs px-1">
                      <span className="text-secondary">Durasi Kerja</span>
                      <span className="font-semibold text-on-surface">
                        {item.attendance.durationHours} jam
                      </span>
                    </div>
                  )}

                  {item.attendance.clockInPhoto && (
                    <div className="rounded-xl overflow-hidden border border-surface-variant/60 bg-surface-container-lowest">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.attendance.clockInPhoto}
                        alt={`Foto verifikasi ${item.courierName}`}
                        className="w-full h-40 object-cover"
                      />
                    </div>
                  )}

                  <div className="space-y-1 text-[11px]">
                    <p className="text-secondary">
                      Alamat Clock-In:{" "}
                      <span className="text-on-surface font-medium">
                        {item.attendance.clockInAddress}
                      </span>
                    </p>
                    {item.attendance.clockOutAddress && (
                      <p className="text-secondary">
                        Alamat Clock-Out:{" "}
                        <span className="text-on-surface font-medium">
                          {item.attendance.clockOutAddress}
                        </span>
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-secondary">
                        Koordinat:{" "}
                        <span className="font-mono text-on-surface">
                          {item.attendance.clockInLat.toFixed(5)},{" "}
                          {item.attendance.clockInLng.toFixed(5)}
                        </span>{" "}
                        (±{item.attendance.clockInAccuracy}m)
                      </p>
                      {mapsUrl && (
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                        >
                          Buka Peta
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    {item.attendance.checkpointName && (
                      <p className="text-secondary">
                        Checkpoint:{" "}
                        <span className="text-on-surface font-medium">
                          {item.attendance.checkpointName}
                        </span>
                        {item.attendance.distanceMeters !== null &&
                          ` · jarak ${item.attendance.distanceMeters}m`}
                        {item.attendance.checkpointRadiusMeters !== null &&
                          ` (radius ${item.attendance.checkpointRadiusMeters}m)`}
                      </p>
                    )}
                  </div>

                  {item.attendance.locationStatus === "outside_radius" && (
                    <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px]">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Absensi tercatat di luar radius checkpoint yang ditetapkan.
                        Perlu peninjauan owner.
                      </span>
                    </div>
                  )}

                  {item.attendance.locationStatus === "location_unavailable" && (
                    <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Akurasi GPS perangkat (±{item.attendance.clockInAccuracy}m)
                        lebih kasar daripada radius checkpoint sehingga lokasi
                        ditandai tidak terbaca.
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-secondary">
                  Belum ada catatan clock-in maupun clock-out untuk tanggal ini.
                </p>
              )}
            </div>
          )}

          {/* Izin / Cuti Card */}
          {showLeave && (
            <div className="p-4 rounded-2xl bg-surface-container-low/60 border border-surface-variant/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-on-surface">
                  <FileCheck2 className="w-4 h-4 text-primary" />
                  <span>Izin / Cuti Disetujui</span>
                </div>
                {item.leave && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-violet-50 border border-violet-200 text-violet-700">
                    Disetujui
                  </span>
                )}
              </div>
              {item.leave ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-secondary">Jenis</span>
                    <span className="font-semibold text-on-surface">
                      {formatLeaveKind(item.leave.type)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-secondary">Rentang Tanggal</span>
                    <span className="font-semibold text-on-surface">
                      {formatDateId(item.leave.startDate)} –{" "}
                      {formatDateId(item.leave.endDate)}
                    </span>
                  </div>
                  <div className="pt-1.5 border-t border-surface-variant/50">
                    <p className="text-[11px] text-secondary">Alasan Kurir:</p>
                    <p className="text-xs text-on-surface mt-0.5">
                      {item.leave.reason}
                    </p>
                  </div>
                  <div className="pt-1.5 border-t border-surface-variant/50 text-[11px] text-secondary space-y-0.5">
                    <p>
                      Disetujui oleh{" "}
                      <span className="font-semibold text-on-surface">
                        {item.leave.approvedBy}
                      </span>
                    </p>
                    <p>
                      Diputuskan pada{" "}
                      <span className="font-medium text-on-surface">
                        {formatTimeWib(item.leave.approvedAt)}
                      </span>
                    </p>
                    {item.leave.reviewNote && (
                      <p className="mt-1 italic text-on-surface">
                        &ldquo;{item.leave.reviewNote}&rdquo;
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-secondary">
                  Tidak ada izin atau cuti yang disetujui pada tanggal ini.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Drawer Footer with Prev / Next Courier Navigation */}
        <div className="p-4 border-t border-surface-variant/60 bg-surface-container-lowest flex items-center justify-between gap-2">
          {typeof currentIndex === "number" && typeof totalItems === "number" ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={onNavigatePrev}
                aria-label="Kurir Sebelumnya"
                className="w-9 h-9 rounded-xl bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-on-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-[11px] font-semibold text-secondary px-1">
                {currentIndex + 1} / {totalItems}
              </span>
              <button
                type="button"
                disabled={!hasNext}
                onClick={onNavigateNext}
                aria-label="Kurir Berikutnya"
                className="w-9 h-9 rounded-xl bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-on-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors"
          >
            Tutup Penelusuran
          </button>
        </div>
      </div>
    </div>
  );
}
