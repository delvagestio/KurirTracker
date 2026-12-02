"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  clearKurirApiCache,
  getDaysAgoYmdClient,
  isUnauthorizedError,
  kurirApi,
} from "@/lib/kurir-client-api";
import { getDefaultHomeRoute, KURIR_ROUTES } from "@/lib/kurir-routes";
import type {
  CourierWithShift,
  DailySummaryRecord,
  EnrichedAttendanceRecord,
  SafeKurirUser,
  SlaConfig,
} from "@/types/kurir";
import type {
  MyScheduleOverviewResponse,
  WeeklyLeaveOverlay,
} from "@/types/schedule";

const REALTIME_POLL_MS = 10_000;

const DEFAULT_SLA: SlaConfig = {
  clockInDeadline: "08:00",
  targetMasuk: "08:00",
  targetKeluar: "17:00",
  lateToleranceMinutes: 15,
  toleransiMenit: 15,
  targetShiftHours: 8,
  ambangKepatuhan: 90,
  dailyRate: 150000,
  onTimeIncentive: 25000,
};

interface KurirSessionContextValue {
  booting: boolean;
  user: SafeKurirUser | null;
  setUser: React.Dispatch<React.SetStateAction<SafeKurirUser | null>>;
  sessionMessage: string | null;
  records: EnrichedAttendanceRecord[];
  slaConfig: SlaConfig;
  setSlaConfig: React.Dispatch<React.SetStateAction<SlaConfig>>;
  dailySummary: Record<string, DailySummaryRecord>;
  couriers: CourierWithShift[];
  approvedLeavesOverlay: WeeklyLeaveOverlay[];
  setApprovedLeavesOverlay: React.Dispatch<
    React.SetStateAction<WeeklyLeaveOverlay[]>
  >;
  lastSyncedAt: string | null;
  syncing: boolean;
  mySchedule: MyScheduleOverviewResponse | null;
  openShift: EnrichedAttendanceRecord | null;
  loadData: (
    activeUser: SafeKurirUser,
    options?: { silent?: boolean },
  ) => Promise<void>;
  handleLoginSuccess: (loggedInUser: SafeKurirUser) => Promise<void>;
  handleLogout: () => Promise<void>;
  handleSessionExpired: (message?: string) => void;
}

const KurirSessionContext = createContext<KurirSessionContextValue | null>(
  null,
);

export function KurirSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<SafeKurirUser | null>(null);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);

  const [records, setRecords] = useState<EnrichedAttendanceRecord[]>([]);
  const [slaConfig, setSlaConfig] = useState<SlaConfig>(DEFAULT_SLA);
  const [dailySummary, setDailySummary] = useState<
    Record<string, DailySummaryRecord>
  >({});
  const [couriers, setCouriers] = useState<CourierWithShift[]>([]);
  const [approvedLeavesOverlay, setApprovedLeavesOverlay] = useState<
    WeeklyLeaveOverlay[]
  >([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [mySchedule, setMySchedule] =
    useState<MyScheduleOverviewResponse | null>(null);

  const inFlightRef = useRef(false);

  const clearClientSession = useCallback((message?: string | null) => {
    clearKurirApiCache();
    setUser(null);
    setRecords([]);
    setCouriers([]);
    setDailySummary({});
    setMySchedule(null);
    setLastSyncedAt(null);
    setSessionMessage(message ?? null);
  }, []);

  const handleSessionExpired = useCallback(
    (message?: string) => {
      clearClientSession(
        message ||
          "Sesi Anda telah berakhir atau tidak valid. Silakan masuk kembali.",
      );
      router.replace(KURIR_ROUTES.login);
    },
    [clearClientSession, router],
  );

  const loadData = useCallback(
    async (activeUser: SafeKurirUser, options: { silent?: boolean } = {}) => {
      if (inFlightRef.current && options.silent) return;
      inFlightRef.current = true;
      if (!options.silent) setSyncing(true);
      try {
        const rollingStartDate = getDaysAgoYmdClient(6);
        const [attRes, courierRes, scheduleRes] = await Promise.all([
          kurirApi.attendance({ startDate: rollingStartDate }),
          activeUser.role === "administrator"
            ? kurirApi.couriers()
            : Promise.resolve({ couriers: [] as CourierWithShift[] }),
          activeUser.role === "kurir"
            ? kurirApi.mySchedule(7).catch(() => null)
            : Promise.resolve(null),
        ]);
        setRecords(attRes.records);
        setSlaConfig(attRes.slaConfig);
        setDailySummary(attRes.dailySummary || {});
        setCouriers(courierRes.couriers);
        if (activeUser.role === "kurir") {
          setMySchedule(scheduleRes);
        } else {
          setMySchedule(null);
        }
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        if (isUnauthorizedError(err)) {
          handleSessionExpired(err instanceof Error ? err.message : undefined);
        }
      } finally {
        inFlightRef.current = false;
        if (!options.silent) setSyncing(false);
      }
    },
    [handleSessionExpired],
  );

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const me = await kurirApi.me();
        if (!active) return;
        setUser(me.user);
        setSessionMessage(null);
        await loadData(me.user);
      } catch {
        if (!active) return;
        setUser(null);
      } finally {
        if (active) setBooting(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [loadData]);

  useEffect(() => {
    if (!user) return;
    const activeUser = user;

    const triggerSync = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void loadData(activeUser, { silent: true });
    };

    const intervalId = window.setInterval(triggerSync, REALTIME_POLL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadData(activeUser, { silent: true });
      }
    };
    const handleFocus = () => {
      void loadData(activeUser, { silent: true });
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, [user, loadData]);

  const handleLoginSuccess = useCallback(
    async (loggedInUser: SafeKurirUser) => {
      setSessionMessage(null);
      setUser(loggedInUser);
      await loadData(loggedInUser);
      router.replace(getDefaultHomeRoute(loggedInUser.role));
    },
    [loadData, router],
  );

  const handleLogout = useCallback(async () => {
    try {
      await kurirApi.logout();
    } catch {
      // Clear local session state even if network fails or session already expired
    } finally {
      clearClientSession(null);
      router.replace(KURIR_ROUTES.login);
    }
  }, [clearClientSession, router]);

  const openShift = useMemo(
    () => records.find((r) => !r.clockOutAt) || null,
    [records],
  );

  const value = useMemo<KurirSessionContextValue>(
    () => ({
      booting,
      user,
      setUser,
      sessionMessage,
      records,
      slaConfig,
      setSlaConfig,
      dailySummary,
      couriers,
      approvedLeavesOverlay,
      setApprovedLeavesOverlay,
      lastSyncedAt,
      syncing,
      mySchedule,
      openShift,
      loadData,
      handleLoginSuccess,
      handleLogout,
      handleSessionExpired,
    }),
    [
      booting,
      user,
      sessionMessage,
      records,
      slaConfig,
      dailySummary,
      couriers,
      approvedLeavesOverlay,
      lastSyncedAt,
      syncing,
      mySchedule,
      openShift,
      loadData,
      handleLoginSuccess,
      handleLogout,
      handleSessionExpired,
    ],
  );

  return (
    <KurirSessionContext.Provider value={value}>
      {children}
    </KurirSessionContext.Provider>
  );
}

export function useKurirSession(): KurirSessionContextValue {
  const ctx = useContext(KurirSessionContext);
  if (!ctx) {
    throw new Error(
      "useKurirSession must be used within KurirSessionProvider",
    );
  }
  return ctx;
}
