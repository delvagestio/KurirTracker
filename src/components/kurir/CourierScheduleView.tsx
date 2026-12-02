"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { CourierShiftDetailSheet } from "@/components/kurir/CourierShiftDetailSheet";
import { TodayScheduleCard } from "@/components/kurir/TodayScheduleCard";
import { UpcomingScheduleList } from "@/components/kurir/UpcomingScheduleList";
import {
  formatTimeWib,
  getTodayYmdClient,
  kurirApi,
} from "@/lib/kurir-client-api";
import {
  addDaysYmd,
  type CourierScheduleBundle,
  type CourierScheduleDayItem,
} from "@/lib/schedule-helpers";
import type { SafeKurirUser } from "@/types/kurir";

const AUTO_REFRESH_MS = 30_000;

function createEmptyBundle(todayStr: string): CourierScheduleBundle {
  return {
    today: {
      id: `my-day-${todayStr}`,
      date: todayStr,
      status: "off",
      shift: null,
      leave: null,
    },
    upcoming: Array.from({ length: 7 }, (_, i) => {
      const date = addDaysYmd(todayStr, i + 1);
      return {
        id: `my-day-${date}`,
        date,
        status: "off" as const,
        shift: null,
        leave: null,
      };
    }),
  };
}

interface CourierScheduleViewProps {
  user: SafeKurirUser;
  hasOpenShift: boolean;
  onBack?: () => void;
  onStartClockIn: () => void;
  onStartClockOut: () => void;
}

export function CourierScheduleView({
  user,
  hasOpenShift,
  onBack,
  onStartClockIn,
  onStartClockOut,
}: CourierScheduleViewProps) {
  const todayStr = useMemo(() => getTodayYmdClient(), []);
  const [schedule, setSchedule] = useState<CourierScheduleBundle>(() =>
    createEmptyBundle(todayStr),
  );
  const [selectedDay, setSelectedDay] =
    useState<CourierScheduleDayItem | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() =>
    new Date().toISOString(),
  );

  const fetchScheduleSnapshot = useCallback(async () => {
    try {
      const res = await kurirApi.mySchedule(7);
      setSchedule({
        today: res.today,
        upcoming: res.upcoming,
      });
      setLoadError(null);
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Gagal memuat jadwal shift dari server.",
      );
    } finally {
      setSyncing(false);
      setLoading(false);
    }
  }, []);

  const handleManualRefresh = useCallback(() => {
    setSyncing(true);
    void fetchScheduleSnapshot();
  }, [fetchScheduleSnapshot]);

  useEffect(() => {
    let active = true;
    kurirApi
      .mySchedule(7)
      .then((res) => {
        if (!active) return;
        setSchedule({
          today: res.today,
          upcoming: res.upcoming,
        });
        setLoadError(null);
        setLastSyncedAt(new Date().toISOString());
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Gagal memuat jadwal shift dari server.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  // Auto-sync berkala & saat tab kembali aktif
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchScheduleSnapshot();
      }
    }, AUTO_REFRESH_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchScheduleSnapshot();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchScheduleSnapshot]);

  return (
    <div className="flex flex-col w-full pb-6">
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white pt-5 pb-10 rounded-b-[28px] shadow-md">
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
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={syncing || loading}
            aria-label="Segarkan Jadwal Saya"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-semibold disabled:opacity-60 transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${syncing || loading ? "animate-spin" : ""}`}
            />
            Segarkan
          </button>
        </div>
      </section>

      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 -mt-5 relative z-20 space-y-4">
      {/* Live Auto-Sync Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-surface-container-lowest border border-surface-variant/60 shadow-sm text-[11px] text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          Sinkron otomatis · {formatTimeWib(lastSyncedAt)}
        </span>
      </div>

      {loadError && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
        >
          {loadError}
        </div>
      )}

      <TodayScheduleCard
        day={schedule.today}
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
    </div>
  );
}
