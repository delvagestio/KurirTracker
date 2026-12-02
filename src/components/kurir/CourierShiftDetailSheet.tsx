"use client";

import { useEffect } from "react";
import {
  CalendarClock,
  CalendarOff,
  Clock,
  FileCheck2,
  MapPin,
  MessageSquareText,
  X,
} from "lucide-react";
import { formatDateId } from "@/lib/kurir-client-api";
import type {
  CourierDayStatus,
  CourierScheduleDayItem,
} from "@/lib/mock-courier-schedule";

const STATUS_BADGE: Record<
  CourierDayStatus,
  { label: string; className: string; Icon: typeof CalendarClock }
> = {
  scheduled: {
    label: "Ada Shift",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Icon: CalendarClock,
  },
  on_leave: {
    label: "Sedang Izin",
    className: "bg-violet-50 text-violet-700 border-violet-200",
    Icon: FileCheck2,
  },
  off: {
    label: "Tidak Ada Jadwal",
    className: "bg-slate-100 text-slate-600 border-slate-200",
    Icon: CalendarOff,
  },
};

function computeCutoffHm(startHm: string, toleranceMinutes: number): string {
  const [hStr, mStr] = startHm.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return startHm;
  const total = h * 60 + m + toleranceMinutes;
  const hh = Math.floor(total / 60) % 24;
  const mm = total % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

interface CourierShiftDetailSheetProps {
  day: CourierScheduleDayItem;
  isToday: boolean;
  hasOpenShift: boolean;
  onStartClockIn?: () => void;
  onStartClockOut?: () => void;
  onClose: () => void;
}

export function CourierShiftDetailSheet({
  day,
  isToday,
  hasOpenShift,
  onStartClockIn,
  onStartClockOut,
  onClose,
}: CourierShiftDetailSheetProps) {
  const badge = STATUS_BADGE[day.status];
  const BadgeIcon = badge.Icon;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail jadwal ${formatDateId(day.date)}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] bg-surface-container-lowest rounded-t-3xl sm:rounded-2xl border border-surface-variant/60 p-5 space-y-4 shadow-2xl max-h-[85dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                Detail Shift
              </p>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badge.className}`}
              >
                <BadgeIcon className="w-3 h-3" />
                {badge.label}
              </span>
            </div>
            <h3 className="font-headline font-bold text-base text-on-surface">
              {formatDateId(day.date)}
              {isToday && (
                <span className="ml-1.5 text-xs font-semibold text-primary">
                  · Hari Ini
                </span>
              )}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Detail Shift"
            className="w-8 h-8 rounded-lg bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-secondary shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {day.shift ? (
          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-xl bg-primary-fixed/20 border border-primary/20 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-secondary flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-primary" />
                  Jam Shift
                </span>
                <span className="font-headline font-bold text-sm text-primary">
                  {day.shift.startTime} – {day.shift.endTime} WIB
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-secondary">Batas Tepat Waktu</span>
                <span className="font-semibold text-on-surface">
                  {computeCutoffHm(
                    day.shift.startTime,
                    day.shift.toleranceMinutes,
                  )}{" "}
                  WIB (+{day.shift.toleranceMinutes} mnt)
                </span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-secondary flex items-center gap-1.5 shrink-0">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  Area Tugas
                </span>
                <span className="font-semibold text-on-surface text-right">
                  {day.shift.area}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-1.5">
              <p className="text-[11px] font-semibold text-secondary flex items-center gap-1.5">
                <MessageSquareText className="w-3.5 h-3.5 text-primary" />
                Catatan dari Owner
              </p>
              <p className="text-xs text-on-surface leading-relaxed">
                {day.shift.note ||
                  "Tidak ada catatan khusus dari owner untuk shift ini."}
              </p>
            </div>
          </div>
        ) : day.leave ? (
          <div className="p-4 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-900 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold">
                Izin {day.leave.type} Disetujui
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800">
                {formatDateId(day.leave.startDate)}
                {day.leave.endDate !== day.leave.startDate
                  ? ` – ${formatDateId(day.leave.endDate)}`
                  : ""}
              </span>
            </div>
            <p className="leading-relaxed">{day.leave.reason}</p>
            {day.leave.reviewNote && (
              <p className="pt-2 border-t border-violet-200/80 italic text-violet-800">
                Catatan Owner: &ldquo;{day.leave.reviewNote}&rdquo;
              </p>
            )}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-surface-container-low text-xs text-secondary leading-relaxed">
            Tidak ada jadwal shift yang ditetapkan pada tanggal ini. Bila Anda
            diminta bertugas secara mendadak, absensi tetap dapat dilakukan dan
            akan ditandai sebagai <strong>Di Luar Jadwal</strong>.
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center gap-2 pt-1">
          {isToday && (onStartClockIn || onStartClockOut) && (
            <button
              type="button"
              onClick={() => {
                onClose();
                if (hasOpenShift) {
                  onStartClockOut?.();
                } else {
                  onStartClockIn?.();
                }
              }}
              className="flex-1 h-10 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95 transition-opacity"
            >
              {hasOpenShift ? "Lanjut Clock-Out" : "Clock-In Sekarang"}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`${
              isToday ? "px-4" : "w-full"
            } h-10 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors`}
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
