"use client";

import { useMemo, useState } from "react";
import {
  CalendarClock,
  CalendarDays,
  CalendarOff,
  ChevronRight,
  FileCheck2,
} from "lucide-react";
import { formatDateId } from "@/lib/kurir-client-api";
import { formatDayHeaderId } from "@/lib/mock-schedules";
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
    label: "Libur",
    className: "bg-slate-100 text-slate-600 border-slate-200",
    Icon: CalendarOff,
  },
};

interface UpcomingScheduleListProps {
  days: CourierScheduleDayItem[];
  onSelectDay: (day: CourierScheduleDayItem) => void;
}

export function UpcomingScheduleList({
  days,
  onSelectDay,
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
      <div className="flex items-center justify-between px-1">
        <h3 className="font-headline font-bold text-sm text-on-surface flex items-center gap-1.5">
          <CalendarDays className="w-4 h-4 text-primary" />
          Jadwal Mendatang
        </h3>
        <span className="text-[11px] font-semibold text-secondary">
          {days.length} hari ke depan
        </span>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(
          [
            { id: "all", label: `Semua (${counts.all})` },
            { id: "scheduled", label: `Shift (${counts.scheduled})` },
            { id: "on_leave", label: `Izin (${counts.on_leave})` },
            { id: "off", label: `Libur (${counts.off})` },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-colors ${
                active
                  ? "bg-primary-container text-white border-primary-container"
                  : "bg-surface-container-lowest text-secondary border-surface-variant hover:text-on-surface"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {filteredDays.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-6 text-center text-xs text-secondary">
          Tidak ada jadwal mendatang untuk filter ini.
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
