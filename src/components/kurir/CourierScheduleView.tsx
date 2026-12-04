"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarRange, X } from "lucide-react";
import { CourierShiftDetailSheet } from "@/components/kurir/CourierShiftDetailSheet";
import { TodayScheduleCard } from "@/components/kurir/TodayScheduleCard";
import { UpcomingScheduleList } from "@/components/kurir/UpcomingScheduleList";
import { getTodayYmdClient, kurirApi } from "@/lib/kurir-client-api";
import {
  buildMonthOptions,
  buildScheduleDays,
  clampDateInMonth,
  getDefaultWeekBoundsInMonth,
  getMonthBoundsYmd,
  type CourierScheduleBundle,
  type CourierScheduleDayItem,
} from "@/lib/schedule-helpers";
import type { SafeKurirUser } from "@/types/kurir";

function createEmptyBundle(
  todayStr: string,
  startDate: string,
  endDate: string,
): CourierScheduleBundle & { days: CourierScheduleDayItem[] } {
  return buildScheduleDays({
    startDate,
    endDate,
    todayYmd: todayStr,
    shifts: [],
    leaves: [],
    defaultToleranceMinutes: 15,
    fallbackArea: "Area Operasional",
  });
}

interface CourierScheduleViewProps {
  user: SafeKurirUser;
  hasOpenShift: boolean;
  serverDate?: string;
  onBack?: () => void;
  onStartClockIn: () => void;
  onStartClockOut: () => void;
}

export function CourierScheduleView({
  user,
  hasOpenShift,
  serverDate,
  onBack,
  onStartClockIn,
  onStartClockOut,
}: CourierScheduleViewProps) {
  const todayStr = serverDate || getTodayYmdClient();
  const currentYm = todayStr.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentYm);
  const monthBounds = useMemo(
    () => getMonthBoundsYmd(selectedMonth),
    [selectedMonth],
  );
  const defaultWeek = useMemo(
    () => getDefaultWeekBoundsInMonth(selectedMonth, todayStr),
    [selectedMonth, todayStr],
  );

  const [rangeFilterActive, setRangeFilterActive] = useState(false);
  const [customStart, setCustomStart] = useState<string>(
    () => getDefaultWeekBoundsInMonth(currentYm, todayStr).start,
  );
  const [customEnd, setCustomEnd] = useState<string>(
    () => getDefaultWeekBoundsInMonth(currentYm, todayStr).end,
  );

  const monthOptions = useMemo(
    () =>
      buildMonthOptions({
        baseYm: currentYm,
        minOffset: -3,
        maxOffset: 3,
        descending: true,
      }),
    [currentYm],
  );

  const activeStart = rangeFilterActive ? customStart : defaultWeek.start;
  const activeEnd = rangeFilterActive ? customEnd : defaultWeek.end;

  const [schedule, setSchedule] = useState<
    CourierScheduleBundle & { days: CourierScheduleDayItem[] }
  >(() =>
    createEmptyBundle(
      todayStr,
      getDefaultWeekBoundsInMonth(currentYm, todayStr).start,
      getDefaultWeekBoundsInMonth(currentYm, todayStr).end,
    ),
  );
  const [selectedDay, setSelectedDay] = useState<CourierScheduleDayItem | null>(
    null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!user.id) return;
    let active = true;
    kurirApi
      .mySchedule(
        !rangeFilterActive
          ? { month: selectedMonth }
          : { startDate: activeStart, endDate: activeEnd },
      )
      .then((res) => {
        if (!active) return;
        const days =
          res.days && res.days.length > 0
            ? res.days
            : [res.today, ...res.upcoming];
        setSchedule({
          today: res.today,
          upcoming: res.upcoming,
          days,
        });
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Gagal memuat jadwal shift dari server.",
        );
      });
    return () => {
      active = false;
    };
  }, [user.id, rangeFilterActive, selectedMonth, activeStart, activeEnd]);

  function handleMonthChange(nextYm: string) {
    const nextWeek = getDefaultWeekBoundsInMonth(nextYm, todayStr);
    setSelectedMonth(nextYm);
    setRangeFilterActive(false);
    setCustomStart(nextWeek.start);
    setCustomEnd(nextWeek.end);
  }

  function handleToggleRangeFilter() {
    if (!rangeFilterActive) {
      setCustomStart(defaultWeek.start);
      setCustomEnd(defaultWeek.end);
      setRangeFilterActive(true);
    } else {
      setRangeFilterActive(false);
    }
  }

  const isTodayInRange = todayStr >= activeStart && todayStr <= activeEnd;

  return (
    <div className="flex flex-col w-full pb-6">
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white pt-5 pb-5 rounded-b-[28px] shadow-md">
        <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Kembali ke Beranda"
                data-testid="page-back-btn"
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shadow-xs active:scale-95 transition-all shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-100/90">
                Jadwal Operasional
              </p>
              <h2 className="font-headline font-bold text-lg text-white truncate">
                Jadwal Shift Saya
              </h2>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 mt-4 relative z-20 space-y-4">
        {loadError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
          >
            {loadError}
          </div>
        )}

        {isTodayInRange && (
          <TodayScheduleCard
            day={schedule.today}
            hasOpenShift={hasOpenShift}
            onStartClockIn={onStartClockIn}
            onStartClockOut={onStartClockOut}
            onOpenDetail={() => setSelectedDay(schedule.today)}
          />
        )}

        <UpcomingScheduleList
          days={schedule.days}
          onSelectDay={setSelectedDay}
          title={rangeFilterActive ? "Daftar Jadwal" : "Jadwal Minggu Ini"}
          todayDate={todayStr}
          emptyMessage="Tidak ada jadwal untuk filter ini."
          headerRight={
            <div className="flex items-center gap-1.5 shrink-0">
              <label htmlFor="schedule-month-filter" className="sr-only">
                Filter Bulan
              </label>
              <select
                id="schedule-month-filter"
                name="month"
                value={selectedMonth}
                onChange={(e) => handleMonthChange(e.target.value)}
                className="min-h-9 rounded-xl bg-surface-container-lowest border border-surface-variant px-2.5 text-xs font-semibold text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
              >
                {monthOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                aria-expanded={rangeFilterActive}
                aria-controls="schedule-compact-range-bar"
                onClick={handleToggleRangeFilter}
                data-testid="schedule-range-toggle-btn"
                className={`min-h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                  rangeFilterActive
                    ? "bg-primary-container text-white border-primary-container"
                    : "bg-surface-container-lowest text-secondary border-surface-variant hover:text-on-surface"
                }`}
              >
                <CalendarRange className="w-3.5 h-3.5" />
                <span>Rentang</span>
              </button>
            </div>
          }
          headerBelow={
            rangeFilterActive ? (
              <div
                id="schedule-compact-range-bar"
                className="flex items-center gap-1.5 rounded-xl bg-surface-container-lowest border border-surface-variant/70 px-2.5 py-1.5 shadow-xs"
              >
                <input
                  id="schedule-range-start"
                  type="date"
                  aria-label="Dari Tanggal"
                  value={customStart}
                  min={monthBounds.start}
                  max={customEnd || monthBounds.end}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const clamped = clampDateInMonth(val, selectedMonth);
                    setCustomStart(clamped);
                    if (customEnd < clamped) setCustomEnd(clamped);
                  }}
                  className="min-w-0 flex-1 h-8 px-2 rounded-lg bg-surface-container-low border border-surface-variant text-[11px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                />
                <span className="text-[11px] text-secondary shrink-0">–</span>
                <input
                  id="schedule-range-end"
                  type="date"
                  aria-label="Sampai Tanggal"
                  value={customEnd}
                  min={customStart || monthBounds.start}
                  max={monthBounds.end}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const clamped = clampDateInMonth(val, selectedMonth);
                    setCustomEnd(clamped);
                    if (customStart > clamped) setCustomStart(clamped);
                  }}
                  className="min-w-0 flex-1 h-8 px-2 rounded-lg bg-surface-container-low border border-surface-variant text-[11px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                />
                <button
                  type="button"
                  onClick={() => setRangeFilterActive(false)}
                  aria-label="Kembali ke tampilan mingguan"
                  data-testid="schedule-range-reset-btn"
                  className="h-8 px-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-[11px] font-semibold text-secondary hover:text-on-surface inline-flex items-center gap-0.5 shrink-0"
                >
                  <X className="w-3 h-3" />
                  <span>Minggu</span>
                </button>
              </div>
            ) : null
          }
        />

        {selectedDay && (
          <CourierShiftDetailSheet
            day={selectedDay}
            isToday={selectedDay.date === todayStr}
            hasOpenShift={hasOpenShift}
            onStartClockIn={onStartClockIn}
            onStartClockOut={onStartClockOut}
            onClose={() => setSelectedDay(null)}
          />
        )}
      </div>
    </div>
  );
}
