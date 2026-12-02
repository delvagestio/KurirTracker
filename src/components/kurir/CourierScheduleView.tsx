"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BellRing, RefreshCw } from "lucide-react";
import { CourierShiftDetailSheet } from "@/components/kurir/CourierShiftDetailSheet";
import { TodayScheduleCard } from "@/components/kurir/TodayScheduleCard";
import { UpcomingScheduleList } from "@/components/kurir/UpcomingScheduleList";
import { formatTimeWib, getTodayYmdClient } from "@/lib/kurir-client-api";
import {
  buildMockCourierSchedule,
  type CourierScheduleBundle,
  type CourierScheduleDayItem,
} from "@/lib/mock-courier-schedule";
import type { SafeKurirUser } from "@/types/kurir";

const AUTO_REFRESH_MS = 30_000;

interface CourierScheduleViewProps {
  user: SafeKurirUser;
  hasOpenShift: boolean;
  onStartClockIn: () => void;
  onStartClockOut: () => void;
}

export function CourierScheduleView({
  user,
  hasOpenShift,
  onStartClockIn,
  onStartClockOut,
}: CourierScheduleViewProps) {
  const todayStr = useMemo(() => getTodayYmdClient(), []);
  const initialBundle = useMemo(
    () => buildMockCourierSchedule(todayStr, user.area || "Area Tugas"),
    [todayStr, user.area],
  );

  const [schedule, setSchedule] =
    useState<CourierScheduleBundle>(initialBundle);
  const [selectedDay, setSelectedDay] =
    useState<CourierScheduleDayItem | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() =>
    new Date().toISOString(),
  );
  const [updateBanner, setUpdateBanner] = useState<string | null>(null);
  const [simTick, setSimTick] = useState(0);

  const handleRefresh = useCallback(() => {
    setSyncing(true);
    window.setTimeout(() => {
      setLastSyncedAt(new Date().toISOString());
      setSyncing(false);
    }, 280);
  }, []);

  // Auto-sync berkala & saat tab kembali aktif
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setLastSyncedAt(new Date().toISOString());
      }
    }, AUTO_REFRESH_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        handleRefresh();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [handleRefresh]);

  function handleSimulateOwnerUpdate() {
    const nextTick = simTick + 1;
    setSimTick(nextTick);
    const nowIso = new Date().toISOString();
    const altTime = nextTick % 2 === 1 ? "08:30" : "08:00";
    const altEnd = nextTick % 2 === 1 ? "17:30" : "17:00";

    setSchedule((prev) => ({
      ...prev,
      today: prev.today.shift
        ? {
            ...prev.today,
            shift: {
              ...prev.today.shift,
              startTime: altTime,
              endTime: altEnd,
              note: `Diperbarui Owner (${formatTimeWib(nowIso)}): Jam shift disesuaikan menjadi ${altTime} – ${altEnd} WIB.`,
            },
          }
        : prev.today,
    }));
    setLastSyncedAt(nowIso);
    setUpdateBanner(
      `Jadwal hari ini diperbarui otomatis (${altTime} – ${altEnd} WIB).`,
    );
  }

  return (
    <div className="px-4 py-4 space-y-4">
      {/* Live Auto-Sync Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-variant/60 text-[11px] text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          Sinkron otomatis · {formatTimeWib(lastSyncedAt)}
        </span>
        <div className="flex items-center gap-1.5">
          {schedule.isMock && (
            <button
              type="button"
              onClick={handleSimulateOwnerUpdate}
              className="px-2 py-1 rounded-lg bg-primary-fixed/40 hover:bg-primary-fixed/70 text-on-primary-fixed-variant font-semibold transition-colors"
            >
              Simulasi Update
            </button>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={syncing}
            aria-label="Segarkan Jadwal Saya"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface font-semibold disabled:opacity-60 transition-colors"
          >
            <RefreshCw
              className={`w-3 h-3 text-primary ${syncing ? "animate-spin" : ""}`}
            />
            Segarkan
          </button>
        </div>
      </div>

      {updateBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <BellRing className="w-4 h-4 text-emerald-700 shrink-0" />
            {updateBanner}
          </span>
          <button
            type="button"
            onClick={() => setUpdateBanner(null)}
            className="text-emerald-700 font-semibold hover:underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      <TodayScheduleCard
        day={schedule.today}
        isMock={schedule.isMock}
        hasOpenShift={hasOpenShift}
        onStartClockIn={onStartClockIn}
        onStartClockOut={onStartClockOut}
        onOpenDetail={() => setSelectedDay(schedule.today)}
      />

      <UpcomingScheduleList
        days={schedule.upcoming}
        onSelectDay={setSelectedDay}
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
  );
}
