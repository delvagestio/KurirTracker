"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  CalendarClock,
  CalendarDays,
  CalendarOff,
  ChevronRight,
  FileCheck2,
} from "lucide-react";
import { formatDateId } from "@/lib/kurir-client-api";
import {
  formatDayHeaderId,
  type CourierDayStatus,
  type CourierScheduleDayItem,
} from "@/lib/schedule-helpers";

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
    label: "Libur",
    className: "bg-slate-100 text-slate-600 border-slate-200",
    Icon: CalendarOff,
  },
};

interface UpcomingScheduleListProps {
  days: CourierScheduleDayItem[];
  onSelectDay: (day: CourierScheduleDayItem) => void;
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  headerBelow?: ReactNode;
  todayDate?: string;
  emptyMessage?: string;
}

export function UpcomingScheduleList({
  days,
  onSelectDay,
  title = "Jadwal Mendatang",
  subtitle,
  headerRight,
  headerBelow,
  todayDate,
  emptyMessage = "Tidak ada jadwal mendatang untuk filter ini.",
}: UpcomingScheduleListProps) {
  const [filter, setFilter] = useState<"all" | CourierDayStatus>("all");

  const filteredDays = useMemo(() => {
    if (filter === "all") return days;
    return days.filter((d) => d.status === filter);
  }, [days, filter]);

  const counts = useMemo(
    () => ({
      all: days.length,
      scheduled: days.filter((d) => d.status === "scheduled").length,
      on_leave: days.filter((d) => d.status === "on_leave").length,
      off: days.filter((d) => d.status === "off").length,
    }),
    [days],
  );

  return (
    <section aria-label="Daftar Jadwal Mendatang" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h3 className="font-headline font-bold text-sm text-on-surface flex items-center gap-1.5">
          <CalendarDays className="w-4 h-4 text-primary" />
          {title}
        </h3>
        {headerRight ? (
          headerRight
        ) : (
          <span className="text-[11px] font-semibold text-secondary">
            {subtitle ?? `${days.length} hari ke depan`}
          </span>
        )}
      </div>

      {headerBelow}

      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-[11px] font-medium text-secondary">
          Status Jadwal
        </span>
        <div>
          <label htmlFor="schedule-status-filter" className="sr-only">
            Filter Status Jadwal
          </label>
          <select
            id="schedule-status-filter"
            name="scheduleStatus"
            value={filter}
            onChange={(e) =>
              setFilter(e.target.value as "all" | CourierDayStatus)
            }
            className="min-h-9 rounded-xl bg-surface-container-lowest border border-surface-variant px-3 text-xs font-semibold text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="all">Semua ({counts.all})</option>
            <option value="scheduled">Shift ({counts.scheduled})</option>
            <option value="on_leave">Izin ({counts.on_leave})</option>
            <option value="off">Libur ({counts.off})</option>
          </select>
        </div>
      </div>

      {filteredDays.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-6 text-center text-xs text-secondary">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredDays.map((day) => {
            const badge = DAY_STATUS_BADGE[day.status];
            const Icon = badge.Icon;
            const header = formatDayHeaderId(day.date);

            return (
              <button
                key={day.id}
                type="button"
                onClick={() => onSelectDay(day)}
                className="w-full text-left bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-3 hover:border-primary/40 transition-colors flex items-center gap-3"
              >
                {/* Date Tile */}
                <div className="w-12 h-12 rounded-xl bg-surface-container-low border border-surface-variant/60 flex flex-col items-center justify-center shrink-0">
                  <span className="text-[10px] font-bold uppercase text-secondary leading-none">
                    {header.dayShort}
                  </span>
                  <span className="font-headline font-bold text-base text-on-surface leading-tight">
                    {header.dayNum}
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-semibold text-xs text-on-surface truncate">
                      {formatDateId(day.date)}
                    </p>
                    {todayDate && day.date === todayDate && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary-fixed/80 text-primary">
                        Hari Ini
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badge.className}`}
                    >
                      <Icon className="w-3 h-3" />
                      {badge.label}
                    </span>
                  </div>
                  {day.shift ? (
                    <p className="text-xs font-semibold text-primary truncate">
                      {day.shift.startTime} – {day.shift.endTime} WIB
                      {day.shift.note ? ` · ${day.shift.note}` : ""}
                    </p>
                  ) : day.leave ? (
                    <p className="text-[11px] text-violet-700 truncate">
                      Izin {day.leave.type}: {day.leave.reason}
                    </p>
                  ) : (
                    <p className="text-[11px] text-secondary">
                      Hari libur / tidak dijadwalkan
                    </p>
                  )}
                </div>

                <ChevronRight className="w-4 h-4 text-secondary shrink-0" />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
