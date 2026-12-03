"use client";

import {
  CalendarClock,
  CalendarOff,
  Clock,
  FileCheck2,
  MapPin,
  MessageSquareText,
} from "lucide-react";
import { MobileBottomSheet } from "@/components/kurir/MobileBottomSheet";
import { formatDateId } from "@/lib/kurir-client-api";
import type {
  CourierDayStatus,
  CourierScheduleDayItem,
} from "@/lib/schedule-helpers";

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

  return (
    <MobileBottomSheet
      title={`${formatDateId(day.date)}${isToday ? " · Hari Ini" : ""}`}
      eyebrow="Detail Shift"
      onClose={onClose}
      headerExtra={
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${badge.className}`}
        >
          <BadgeIcon className="w-3 h-3" />
          {badge.label}
        </span>
      }
      footer={
        <div className="flex items-center gap-2">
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
              className="flex-1 min-h-11 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95 transition-opacity"
            >
              {hasOpenShift ? "Lanjut Clock-Out" : "Clock-In Sekarang"}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`${
              isToday ? "px-4" : "w-full"
            } min-h-11 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors`}
          >
            Tutup
          </button>
        </div>
      }
    >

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

    </MobileBottomSheet>
  );
}
