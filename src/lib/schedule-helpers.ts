import type {
  ComplianceBoardItem,
  ComplianceStatus,
  ComplianceSummaryCounts,
} from "@/types/compliance";
import type { LeaveRequestStatus, LeaveRequestType } from "@/types/kurir";
import type { WeeklyShiftItem } from "@/types/schedule";

export const WORK_DAY_OPTIONS = [
  { value: 1, short: "Sen", label: "Senin" },
  { value: 2, short: "Sel", label: "Selasa" },
  { value: 3, short: "Rab", label: "Rabu" },
  { value: 4, short: "Kam", label: "Kamis" },
  { value: 5, short: "Jum", label: "Jumat" },
  { value: 6, short: "Sab", label: "Sabtu" },
  { value: 0, short: "Min", label: "Minggu" },
] as const;

export const COMPLIANCE_STATUS_ORDER: ComplianceStatus[] = [
  "present",
  "late",
  "not_clocked_in",
  "absent",
  "on_leave",
  "scheduled",
  "unscheduled",
];

export type CourierDayStatus = "scheduled" | "on_leave" | "off";

export interface CourierScheduleDayItem {
  id: string;
  date: string; // YYYY-MM-DD
  status: CourierDayStatus;
  shift: {
    shiftId: string;
    startTime: string;
    endTime: string;
    toleranceMinutes: number;
    note: string | null;
    area: string;
  } | null;
  leave: {
    id: string;
    type: LeaveRequestType;
    startDate: string;
    endDate: string;
    reason: string;
    reviewNote: string | null;
  } | null;
}

export interface CourierScheduleBundle {
  today: CourierScheduleDayItem;
  upcoming: CourierScheduleDayItem[];
}

export interface LeaveItem {
  id: string;
  courierId: string;
  courierName: string;
  employeeId: string;
  area: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  type: LeaveRequestType;
  reason: string;
  status: LeaveRequestStatus;
  reviewedBy: string | null;
  reviewerName?: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  affectedShiftsCount?: number;
  hasAttendanceConflict?: boolean;
}

export function addDaysYmd(dateYmd: string, delta: number): string {
  const [y, m, d] = dateYmd.split("-").map((v) => Number.parseInt(v, 10));
  if (!y || !m || !d) return dateYmd;
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

/**
 * Mengembalikan tanggal Senin (YYYY-MM-DD) dari minggu yang memuat `dateYmd`.
 */
export function getMondayOfWeekYmd(dateYmd: string): string {
  const [y, m, d] = dateYmd.split("-").map((v) => Number.parseInt(v, 10));
  if (!y || !m || !d) return dateYmd;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return dt.toISOString().slice(0, 10);
}

export function getWeekDatesYmd(mondayYmd: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysYmd(mondayYmd, i));
}

const DAY_NAMES_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const MONTH_NAMES_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function formatDayHeaderId(dateYmd: string): {
  dayShort: string;
  dayNum: string;
  monthShort: string;
} {
  const [y, m, d] = dateYmd.split("-").map((v) => Number.parseInt(v, 10));
  if (!y || !m || !d) return { dayShort: "-", dayNum: "-", monthShort: "-" };
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    dayShort: DAY_NAMES_ID[dt.getUTCDay()] ?? "-",
    dayNum: String(d),
    monthShort: MONTH_NAMES_ID[m - 1] ?? "-",
  };
}

export function formatWeekRangeId(mondayYmd: string): string {
  const sundayYmd = addDaysYmd(mondayYmd, 6);
  const start = formatDayHeaderId(mondayYmd);
  const end = formatDayHeaderId(sundayYmd);
  const endYear = sundayYmd.slice(0, 4);
  if (start.monthShort === end.monthShort) {
    return `${start.dayNum} – ${end.dayNum} ${end.monthShort} ${endYear}`;
  }
  return `${start.dayNum} ${start.monthShort} – ${end.dayNum} ${end.monthShort} ${endYear}`;
}

/**
 * Memeriksa apakah dua rentang jam `HH:mm` beririsan untuk kurir & tanggal yang sama.
 */
export function findScheduleConflict(
  shifts: WeeklyShiftItem[],
  candidate: {
    courierId: string;
    date: string;
    startTime: string;
    endTime: string;
    excludeShiftId?: string;
  },
): WeeklyShiftItem | null {
  for (const shift of shifts) {
    if (shift.status === "cancelled") continue;
    if (candidate.excludeShiftId && shift.shiftId === candidate.excludeShiftId) {
      continue;
    }
    if (shift.courierId !== candidate.courierId) continue;
    if (shift.date !== candidate.date) continue;
    if (
      candidate.startTime < shift.endTime &&
      shift.startTime < candidate.endTime
    ) {
      return shift;
    }
  }
  return null;
}

export function countDaysInclusive(startDate: string, endDate: string): number {
  const s = new Date(`${startDate}T00:00:00Z`).getTime();
  const e = new Date(`${endDate}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.round((e - s) / 86_400_000) + 1;
}

/**
 * Mendeteksi pengajuan izin yang beririsan tanggal dengan pengajuan lain
 * yang berstatus `pending` atau `approved` untuk kurir yang sama.
 */
export function findOverlappingLeave<
  T extends { id: string; startDate: string; endDate: string; status: LeaveRequestStatus },
>(
  requests: T[],
  candidate: { startDate: string; endDate: string; excludeId?: string },
): T | null {
  for (const req of requests) {
    if (req.status !== "pending" && req.status !== "approved") continue;
    if (candidate.excludeId && req.id === candidate.excludeId) continue;
    if (candidate.startDate <= req.endDate && req.startDate <= candidate.endDate) {
      return req;
    }
  }
  return null;
}

export function computeComplianceSummary(
  items: ComplianceBoardItem[],
): ComplianceSummaryCounts {
  const counts: ComplianceSummaryCounts = {
    total: items.length,
    scheduled: 0,
    present: 0,
    late: 0,
    not_clocked_in: 0,
    absent: 0,
    on_leave: 0,
    unscheduled: 0,
    outsideLocationCount: 0,
  };

  for (const item of items) {
    counts[item.status] += 1;
    if (
      item.attendance &&
      (item.attendance.locationStatus === "outside_radius" ||
        item.attendance.locationStatus === "location_unavailable")
    ) {
      counts.outsideLocationCount += 1;
    }
  }

  return counts;
}
