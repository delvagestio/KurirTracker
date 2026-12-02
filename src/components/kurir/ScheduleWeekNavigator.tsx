"use client";

import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import {
  addDaysYmd,
  getMondayOfWeekYmd,
} from "@/lib/schedule-helpers";

interface ScheduleWeekNavigatorProps {
  weekStart: string;
  currentWeekMonday: string;
  onChangeWeekStart: (mondayYmd: string) => void;
}

function getRelativeWeekLabel(
  weekStart: string,
  currentWeekMonday: string,
): string {
  const diffMs =
    new Date(`${weekStart}T00:00:00Z`).getTime() -
    new Date(`${currentWeekMonday}T00:00:00Z`).getTime();
  const diffWeeks = Math.round(diffMs / (7 * 86_400_000));
  if (diffWeeks === 0) return "Minggu Ini";
  if (diffWeeks === -1) return "Minggu Lalu";
  if (diffWeeks === 1) return "Minggu Depan";
  if (diffWeeks < 0) return `${Math.abs(diffWeeks)} Minggu Lalu`;
  return `${diffWeeks} Minggu Lagi`;
}

export function ScheduleWeekNavigator({
  weekStart,
  currentWeekMonday,
  onChangeWeekStart,
}: ScheduleWeekNavigatorProps) {
  const prevWeek = addDaysYmd(currentWeekMonday, -7);
  const nextWeek = addDaysYmd(currentWeekMonday, 7);
  const relLabel = getRelativeWeekLabel(weekStart, currentWeekMonday);

  const presets = [
    { label: "Minggu Lalu", value: prevWeek },
    { label: "Minggu Ini", value: currentWeekMonday },
    { label: "Minggu Depan", value: nextWeek },
  ] as const;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Pintasan Minggu"
        className="inline-flex rounded-xl bg-surface-container-low p-1 gap-1"
      >
        {presets.map((preset) => {
          const active = weekStart === preset.value;
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={active}
              onClick={() => onChangeWeekStart(preset.value)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                active
                  ? "bg-primary-container text-white shadow-xs"
                  : "text-secondary hover:text-on-surface"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <div className="inline-flex items-center rounded-xl bg-surface-container-low border border-surface-variant p-1 gap-1">
        <button
          type="button"
          aria-label="Minggu Sebelumnya"
          onClick={() => onChangeWeekStart(addDaysYmd(weekStart, -7))}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-secondary hover:text-on-surface hover:bg-surface-container-lowest transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <label className="relative flex items-center gap-1.5 px-2 h-8 text-xs font-semibold text-on-surface">
          <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
          <input
            type="date"
            aria-label="Lompat ke Minggu dari Tanggal"
            value={weekStart}
            onChange={(e) => {
              if (e.target.value) {
                onChangeWeekStart(getMondayOfWeekYmd(e.target.value));
              }
            }}
            className="bg-transparent text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
          />
        </label>

        <button
          type="button"
          aria-label="Minggu Berikutnya"
          onClick={() => onChangeWeekStart(addDaysYmd(weekStart, 7))}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-secondary hover:text-on-surface hover:bg-surface-container-lowest transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <span className="hidden xl:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-surface-container text-secondary">
        {relLabel}
      </span>
    </div>
  );
}
