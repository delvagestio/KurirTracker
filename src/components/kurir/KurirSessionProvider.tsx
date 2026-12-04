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
  getMsUntilNextWibMidnight,
  isActiveOpenShiftOnWibDate,
  isShiftOnWibDate,
} from "@/lib/geo-distance";
import {
  clearKurirApiCache,
  getDaysAgoYmdClient,
  getTodayYmdClient,
  isUnauthorizedError,
  kurirApi,
} from "@/lib/kurir-client-api";
import { getDefaultHomeRoute, KURIR_ROUTES } from "@/lib/kurir-routes";
import type {
  CourierWithShift,
  DailySummaryRecord,
  EnrichedAttendanceRecord,
  SafeKurirUser,
} from "@/types/kurir";
import type {
  MyScheduleOverviewResponse,
  WeeklyLeaveOverlay,
} from "@/types/schedule";

const REALTIME_POLL_MS = 12_000;

interface KurirSessionContextValue {
  booting: boolean;
  user: SafeKurirUser | null;
  setUser: React.Dispatch<React.SetStateAction<SafeKurirUser | null>>;
  sessionMessage: string | null;
  records: EnrichedAttendanceRecord[];
  dailySummary: Record<string, DailySummaryRecord>;
  couriers: CourierWithShift[];
  approvedLeavesOverlay: WeeklyLeaveOverlay[];
  setApprovedLeavesOverlay: React.Dispatch<
    React.SetStateAction<WeeklyLeaveOverlay[]>
  >;
  lastSyncedAt: string | null;
  syncing: boolean;
  syncError: string | null;
  serverDate: string;
  mySchedule: MyScheduleOverviewResponse | null;
  currentShift: EnrichedAttendanceRecord | null;
  openShift: EnrichedAttendanceRecord | null;
  upsertAttendanceRecord: (record: EnrichedAttendanceRecord) => void;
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
  const [currentShiftState, setCurrentShiftState] =
    useState<EnrichedAttendanceRecord | null>(null);
  const [serverDate, setServerDate] = useState<string>(() =>
    getTodayYmdClient(),
  );
  const [dailySummary, setDailySummary] = useState<
    Record<string, DailySummaryRecord>
  >({});
  const [couriers, setCouriers] = useState<CourierWithShift[]>([]);
  const [approvedLeavesOverlay, setApprovedLeavesOverlay] = useState<
    WeeklyLeaveOverlay[]
  >([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [mySchedule, setMySchedule] =
    useState<MyScheduleOverviewResponse | null>(null);

  const inFlightRef = useRef(false);
  const reqSeqRef = useRef(0);

  const clearClientSession = useCallback((message?: string | null) => {
    reqSeqRef.current += 1;
    inFlightRef.current = false;
    setSyncing(false);
    clearKurirApiCache();
    setUser(null);
    setRecords([]);
    setCurrentShiftState(null);
    setCouriers([]);
    setDailySummary({});
    setMySchedule(null);
    setLastSyncedAt(null);
    setSyncError(null);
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

  /**
   * Menerapkan respons mutasi (Clock-In / Clock-Out) secara langsung ke state klien
   * sekaligus membatalkan polling lama yang masih in-flight (anti race-condition).
   */
  const upsertAttendanceRecord = useCallback(
    (record: EnrichedAttendanceRecord) => {
      reqSeqRef.current += 1;
      inFlightRef.current = false;
      setSyncing(false);
      clearKurirApiCache();
      setRecords((prev) => {
        const next = [record, ...prev.filter((r) => r.id !== record.id)];
        next.sort((a, b) =>
          (b.clockInAt || "").localeCompare(a.clockInAt || ""),
        );
        return next;
      });
      setCurrentShiftState((prev) => {
        if (prev && prev.id === record.id) return record;
        if (isShiftOnWibDate(record, serverDate)) return record;
        return prev;
      });
      if (record.date && record.date > serverDate) {
        setServerDate(record.date);
      }
      setLastSyncedAt(new Date().toISOString());
      setSyncError(null);
    },
    [serverDate],
  );

  const loadData = useCallback(
    async (activeUser: SafeKurirUser, options: { silent?: boolean } = {}) => {
      if (inFlightRef.current && options.silent) return;
      const mySeq = ++reqSeqRef.current;
      inFlightRef.current = true;
      if (!options.silent) setSyncing(true);
      try {
        const rollingStartDate = getDaysAgoYmdClient(6);
        const [attRes, courierRes, scheduleRes] = await Promise.all([
          kurirApi.attendance({
            startDate: rollingStartDate,
            includePhotos: "false",
          }),
          activeUser.role === "administrator"
            ? kurirApi.couriers()
            : Promise.resolve({ couriers: [] as CourierWithShift[] }),
          activeUser.role === "kurir"
            ? kurirApi.mySchedule(7).catch(() => null)
            : Promise.resolve(null),
        ]);

        // Abaikan respons bila ada mutasi/request lebih baru (cegah overwrite state oleh polling lama)
        if (reqSeqRef.current !== mySeq) return;

        setRecords(attRes.records || []);
        setDailySummary(attRes.dailySummary || {});
        setServerDate(attRes.serverDate || getTodayYmdClient());
        setCurrentShiftState(attRes.currentShift ?? null);
        setCouriers(courierRes.couriers || []);
        if (activeUser.role === "kurir") {
          setMySchedule(scheduleRes);
        } else {
          setMySchedule(null);
        }
        setLastSyncedAt(new Date().toISOString());
        setSyncError(null);
      } catch (err) {
        if (reqSeqRef.current !== mySeq) return;
        if (isUnauthorizedError(err)) {
          handleSessionExpired(err instanceof Error ? err.message : undefined);
          return;
        }
        if (!options.silent) {
          setSyncError(
            err instanceof Error
              ? err.message
              : "Gagal menyinkronkan data terbaru.",
          );
        }
      } finally {
        if (reqSeqRef.current === mySeq) {
          inFlightRef.current = false;
          if (!options.silent) setSyncing(false);
        }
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
      const clientToday = getTodayYmdClient();
      if (clientToday !== serverDate) {
        clearKurirApiCache();
        setServerDate(clientToday);
      }
      void loadData(activeUser, { silent: true });
    };

    const intervalId = window.setInterval(triggerSync, REALTIME_POLL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        const clientToday = getTodayYmdClient();
        if (clientToday !== serverDate) {
          clearKurirApiCache();
          setServerDate(clientToday);
        }
        void loadData(activeUser, { silent: true });
      }
    };
    const handleFocus = () => {
      const clientToday = getTodayYmdClient();
      if (clientToday !== serverDate) {
        clearKurirApiCache();
        setServerDate(clientToday);
      }
      void loadData(activeUser, { silent: true });
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, [user, loadData, serverDate]);

  // Timer pergantian hari tepat pukul 00:00 WIB: reset status/tampilan Clock-In otomatis tanpa perlu reload halaman
  useEffect(() => {
    const delayMs = getMsUntilNextWibMidnight(new Date()) + 50;
    const timerId = window.setTimeout(() => {
      clearKurirApiCache();
      setServerDate(getTodayYmdClient());
      if (user) {
        void loadData(user, { silent: true });
      }
    }, delayMs);
    return () => window.clearTimeout(timerId);
  }, [serverDate, user, loadData]);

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

  const openShift = useMemo(() => {
    const fromRecords = records.find((r) =>
      isActiveOpenShiftOnWibDate(r, serverDate),
    );
    if (fromRecords) return fromRecords;
    if (
      currentShiftState &&
      isActiveOpenShiftOnWibDate(currentShiftState, serverDate)
    ) {
      return currentShiftState;
    }
    return null;
  }, [records, currentShiftState, serverDate]);

  const currentShift = useMemo(() => {
    if (openShift) return openShift;
    const todayRec = records.find((r) => isShiftOnWibDate(r, serverDate));
    if (todayRec) return todayRec;
    if (currentShiftState && isShiftOnWibDate(currentShiftState, serverDate)) {
      return currentShiftState;
    }
    return null;
  }, [openShift, records, serverDate, currentShiftState]);

  const value = useMemo<KurirSessionContextValue>(
    () => ({
      booting,
      user,
      setUser,
      sessionMessage,
      records,
      dailySummary,
      couriers,
      approvedLeavesOverlay,
      setApprovedLeavesOverlay,
      lastSyncedAt,
      syncing,
      syncError,
      serverDate,
      mySchedule,
      currentShift,
      openShift,
      upsertAttendanceRecord,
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
      dailySummary,
      couriers,
      approvedLeavesOverlay,
      lastSyncedAt,
      syncing,
      syncError,
      serverDate,
      mySchedule,
      currentShift,
      openShift,
      upsertAttendanceRecord,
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
