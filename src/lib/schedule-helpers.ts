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
    if (
      candidate.excludeShiftId &&
      shift.shiftId === candidate.excludeShiftId
    ) {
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
  T extends {
    id: string;
    startDate: string;
    endDate: string;
    status: LeaveRequestStatus;
  },
>(
  requests: T[],
  candidate: { startDate: string; endDate: string; excludeId?: string },
): T | null {
  for (const req of requests) {
    if (req.status !== "pending" && req.status !== "approved") continue;
    if (candidate.excludeId && req.id === candidate.excludeId) continue;
    if (
      candidate.startDate <= req.endDate &&
      req.startDate <= candidate.endDate
    ) {
      return req;
    }
  }
  return null;
}

export function getMonthBoundsYmd(ym: string): { start: string; end: string } {
  const [yStr, mStr] = ym.split("-");
  const y = Number.parseInt(yStr, 10);
  const mIdx = Number.parseInt(mStr, 10) - 1;
  if (!Number.isFinite(y) || !Number.isFinite(mIdx) || mIdx < 0 || mIdx > 11) {
    return { start: `${ym}-01`, end: `${ym}-28` };
  }
  const start = new Date(Date.UTC(y, mIdx, 1)).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(y, mIdx + 1, 0)).toISOString().slice(0, 10);
  return { start, end };
}

export function getDefaultWeekBoundsInMonth(
  targetYm: string,
  todayYmd: string,
): { start: string; end: string } {
  const bounds = getMonthBoundsYmd(targetYm);
  if (targetYm === todayYmd.slice(0, 7)) {
    const monday = getMondayOfWeekYmd(todayYmd);
    const sunday = addDaysYmd(monday, 6);
    return {
      start: monday < bounds.start ? bounds.start : monday,
      end: sunday > bounds.end ? bounds.end : sunday,
    };
  }
  const sevenEnd = addDaysYmd(bounds.start, 6);
  return {
    start: bounds.start,
    end: sevenEnd > bounds.end ? bounds.end : sevenEnd,
  };
}

const MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function shiftMonthYm(ym: string, deltaMonths: number): string {
  const [yearStr, monthStr] = ym.split("-");
  const yearNum = Number.parseInt(yearStr, 10);
  const monthNum = Number.parseInt(monthStr, 10);
  if (!Number.isFinite(yearNum) || !Number.isFinite(monthNum)) return ym;
  const date = new Date(Date.UTC(yearNum, monthNum - 1 + deltaMonths, 1));
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function formatMonthLabel(ym: string): string {
  const [yearStr, monthStr] = ym.split("-");
  const yearNum = Number.parseInt(yearStr, 10);
  const monthNum = Number.parseInt(monthStr, 10);
  if (!Number.isFinite(yearNum) || !Number.isFinite(monthNum)) return ym;
  const date = new Date(Date.UTC(yearNum, monthNum - 1, 1));
  return MONTH_LABEL_FORMATTER.format(date);
}

export function buildMonthOptions(params: {
  baseYm: string;
  minOffset?: number;
  maxOffset?: number;
  extraMonths?: Iterable<string>;
  descending?: boolean;
}): Array<{ value: string; label: string }> {
  const minOffset = params.minOffset ?? -5;
  const maxOffset = params.maxOffset ?? 0;
  const monthSet = new Set<string>();

  for (let offset = minOffset; offset <= maxOffset; offset += 1) {
    monthSet.add(shiftMonthYm(params.baseYm, offset));
  }

  if (params.extraMonths) {
    for (const ym of params.extraMonths) {
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) {
        monthSet.add(ym);
      }
    }
  }

  const sorted = Array.from(monthSet).sort((a, b) =>
    params.descending === false ? a.localeCompare(b) : b.localeCompare(a),
  );
  return sorted.map((value) => ({ value, label: formatMonthLabel(value) }));
}

export function clampDateInMonth(dateYmd: string, targetYm: string): string {
  const bounds = getMonthBoundsYmd(targetYm);
  if (dateYmd < bounds.start) return bounds.start;
  if (dateYmd > bounds.end) return bounds.end;
  return dateYmd;
}

export function leaveOverlapsMonth(
  item: Pick<LeaveItem, "startDate" | "endDate">,
  monthYm: string,
): boolean {
  const startYm = item.startDate.slice(0, 7);
  const endYm = item.endDate.slice(0, 7);
  return startYm <= monthYm && endYm >= monthYm;
}

export function buildLeaveMonthOptions(
  todayYmd: string,
  items: Array<Pick<LeaveItem, "startDate" | "endDate">>,
): Array<{ value: string; label: string }> {
  const extraMonths: string[] = [];
  for (const item of items) {
    const startYm = item.startDate.slice(0, 7);
    const endYm = item.endDate.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(startYm) || !/^\d{4}-\d{2}$/.test(endYm)) {
      continue;
    }
    let cursor = startYm;
    let guard = 0;
    while (cursor <= endYm && guard < 24) {
      extraMonths.push(cursor);
      cursor = shiftMonthYm(cursor, 1);
      guard += 1;
    }
  }
  return buildMonthOptions({
    baseYm: todayYmd.slice(0, 7),
    minOffset: -5,
    maxOffset: 0,
    extraMonths,
    descending: true,
  });
}

const YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const YM_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Menentukan rentang tanggal jadwal kurir secara konsisten antara server & static client.
 * `daysAhead` bersifat inklusif (contoh: 7 menghasilkan 7 hari: today s.d. today + 6).
 */
export function resolveScheduleWindow(params: {
  todayYmd: string;
  month?: string;
  startDate?: string;
  endDate?: string;
  daysAhead?: number;
}): { startDate: string; endDate: string; mode: "week" | "range" } {
  const rawStart = params.startDate?.trim();
  const rawEnd = params.endDate?.trim();
  const useRange = Boolean(
    rawStart &&
    rawEnd &&
    YMD_PATTERN.test(rawStart) &&
    YMD_PATTERN.test(rawEnd) &&
    rawStart <= rawEnd,
  );

  let startDate: string;
  let rawRangeEnd: string;
  let mode: "week" | "range";

  if (useRange) {
    startDate = rawStart!;
    rawRangeEnd = rawEnd!;
    mode = "range";
  } else if (params.daysAhead !== undefined) {
    const clampedDays = Math.max(1, Math.min(30, params.daysAhead));
    startDate = params.todayYmd;
    rawRangeEnd = addDaysYmd(params.todayYmd, clampedDays - 1);
    mode = "week";
  } else {
    const rawMonth = params.month?.trim();
    const targetMonth =
      rawMonth && YM_PATTERN.test(rawMonth)
        ? rawMonth
        : params.todayYmd.slice(0, 7);
    const weekBounds = getDefaultWeekBoundsInMonth(
      targetMonth,
      params.todayYmd,
    );
    startDate = weekBounds.start;
    rawRangeEnd = weekBounds.end;
    mode = "week";
  }

  const maxAllowedEnd = addDaysYmd(startDate, 30);
  const endDate = rawRangeEnd > maxAllowedEnd ? maxAllowedEnd : rawRangeEnd;
  return { startDate, endDate, mode };
}

export interface ScheduleDayShiftInput {
  shiftId: string;
  date: string;
  startTime: string;
  endTime: string;
  toleranceMinutes?: number | null;
  note?: string | null;
  area?: string | null;
}

export interface ScheduleDayLeaveInput {
  id: string;
  type: LeaveRequestType;
  startDate: string;
  endDate: string;
  reason: string;
  reviewNote?: string | null;
}

export function buildScheduleDays(params: {
  startDate: string;
  endDate: string;
  todayYmd: string;
  shifts: ScheduleDayShiftInput[];
  leaves: ScheduleDayLeaveInput[];
  defaultToleranceMinutes: number;
  fallbackArea: string;
  maxDays?: number;
}): {
  days: CourierScheduleDayItem[];
  today: CourierScheduleDayItem;
  upcoming: CourierScheduleDayItem[];
} {
  const maxDays = params.maxDays ?? 31;
  const dates: string[] = [];
  let cursor = params.startDate;
  while (cursor <= params.endDate && dates.length < maxDays) {
    dates.push(cursor);
    cursor = addDaysYmd(cursor, 1);
  }

  const buildOne = (date: string): CourierScheduleDayItem => {
    const shift = params.shifts.find((s) => s.date === date) ?? null;
    const leave =
      params.leaves.find((lv) => lv.startDate <= date && date <= lv.endDate) ??
      null;
    const status: CourierDayStatus = leave
      ? "on_leave"
      : shift
        ? "scheduled"
        : "off";

    return {
      id: `my-day-${date}`,
      date,
      status,
      shift: shift
        ? {
            shiftId: shift.shiftId,
            startTime: shift.startTime,
            endTime: shift.endTime,
            toleranceMinutes:
              typeof shift.toleranceMinutes === "number"
                ? shift.toleranceMinutes
                : params.defaultToleranceMinutes,
            note: shift.note ?? null,
            area: shift.area || params.fallbackArea,
          }
        : null,
      leave: leave
        ? {
            id: leave.id,
            type: leave.type,
            startDate: leave.startDate,
            endDate: leave.endDate,
            reason: leave.reason,
            reviewNote: leave.reviewNote ?? null,
          }
        : null,
    };
  };

  const days = dates.map(buildOne);
  const today =
    days.find((d) => d.date === params.todayYmd) ?? buildOne(params.todayYmd);
  return {
    days,
    today,
    upcoming: days.slice(1),
  };
}
