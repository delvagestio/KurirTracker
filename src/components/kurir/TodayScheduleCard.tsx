"use client";

import {
  CalendarClock,
  CalendarOff,
  ChevronRight,
  Clock,
  FileCheck2,
  MapPin,
  Sparkles,
} from "lucide-react";
import { formatDateId } from "@/lib/kurir-client-api";
import type {
  CourierDayStatus,
  CourierScheduleDayItem,
} from "@/lib/mock-courier-schedule";

const DAY_STATUS_BADGE: Record<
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

interface TodayScheduleCardProps {
  day: CourierScheduleDayItem;
  isMock?: boolean;
  compact?: boolean;
  hasOpenShift?: boolean;
  onStartClockIn?: () => void;
  onStartClockOut?: () => void;
  onOpenDetail?: () => void;
  onOpenAllSchedules?: () => void;
}

export function TodayScheduleCard({
  day,
  isMock = false,
  compact = false,
  hasOpenShift = false,
  onStartClockIn,
  onStartClockOut,
  onOpenDetail,
  onOpenAllSchedules,
}: TodayScheduleCardProps) {
  const badge = DAY_STATUS_BADGE[day.status];
  const BadgeIcon = badge.Icon;

  return (
    <section
      aria-label="Kartu Jadwal Hari Ini"
      className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-4 shadow-sm space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
              Jadwal Hari Ini
            </p>
            {isMock && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-primary-fixed/50 text-on-primary-fixed-variant">
                <Sparkles className="w-2.5 h-2.5" />
                Tiruan
              </span>
            )}
          </div>
          <h2 className="font-headline font-bold text-base text-on-surface mt-0.5 truncate">
            {formatDateId(day.date)}
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 ${badge.className}`}
        >
          <BadgeIcon className="w-3.5 h-3.5" />
          {badge.label}
        </span>
      </div>

      {day.status === "scheduled" && day.shift ? (
        <div className="p-3 rounded-xl bg-primary-fixed/20 border border-primary/20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-headline font-bold text-base text-primary">
              <Clock className="w-4 h-4 shrink-0" />
              {day.shift.startTime} – {day.shift.endTime} WIB
            </span>
            <span className="text-[11px] font-semibold text-on-primary-fixed-variant">
              Toleransi {day.shift.toleranceMinutes} mnt
            </span>
          </div>
          <p className="text-xs text-secondary flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="truncate">{day.shift.area}</span>
          </p>
          {!compact && day.shift.note && (
            <p className="text-xs text-on-surface bg-surface-container-lowest/80 rounded-lg p-2.5 border border-primary/10 leading-relaxed">
              {day.shift.note}
            </p>
          )}
        </div>
      ) : day.status === "on_leave" && day.leave ? (
        <div className="p-3 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-900 space-y-1">
          <p className="font-semibold">Izin {day.leave.type} disetujui</p>
          <p>{day.leave.reason}</p>
        </div>
      ) : (
        <div className="p-3 rounded-xl bg-surface-container-low text-xs text-secondary leading-relaxed">
          Tidak ada shift terjadwal hari ini. Anda tetap dapat melakukan absensi
          bila mendapat penugasan mendadak (akan ditandai di luar jadwal).
        </div>
      )}

      {compact && onOpenAllSchedules ? (
        <button
          type="button"
          onClick={onOpenAllSchedules}
          className="w-full h-9 rounded-xl bg-surface-container-low hover:bg-surface-container text-primary text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors"
        >
          <span>Lihat Jadwal Mendatang</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      ) : (
        (onStartClockIn || onStartClockOut || onOpenDetail) && (
          <div className="flex items-center gap-2 pt-1">
            {(onStartClockIn || onStartClockOut) && (
              <button
                type="button"
                onClick={hasOpenShift ? onStartClockOut : onStartClockIn}
                className="flex-1 h-10 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95 transition-opacity"
              >
                {hasOpenShift ? "Lanjut Clock-Out" : "Clock-In Sekarang"}
              </button>
            )}
            {onOpenDetail && (
              <button
                type="button"
                onClick={onOpenDetail}
                className="h-10 px-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors"
              >
                Detail
              </button>
            )}
          </div>
        )
      )}
    </section>
  );
}
