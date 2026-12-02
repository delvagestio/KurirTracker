import type {
  ScheduleCourierOption,
  WeeklyLeaveOverlay,
  WeeklyShiftItem,
} from "@/types/schedule";

function createAvatarDataUri(initials: string, bgHex: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="${bgHex}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-size="34" font-weight="700">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const MOCK_SCHEDULE_COURIERS: ScheduleCourierOption[] = [
  {
    id: "mock-kurir-01",
    name: "Raka Pratama",
    employeeId: "KR-101",
    area: "Jakarta Selatan · Kemang",
    avatarUrl: createAvatarDataUri("RP", "#0f766e"),
    defaultStartTime: "08:00",
    defaultEndTime: "17:00",
    lateToleranceMinutes: 15,
  },
  {
    id: "mock-kurir-02",
    name: "Dimas Saputra",
    employeeId: "KR-102",
    area: "Jakarta Barat · Puri",
    avatarUrl: createAvatarDataUri("DS", "#b45309"),
    defaultStartTime: "08:00",
    defaultEndTime: "17:00",
    lateToleranceMinutes: 15,
  },
  {
    id: "mock-kurir-03",
    name: "Fajar Nugroho",
    employeeId: "KR-103",
    area: "Jakarta Timur · Cakung",
    avatarUrl: createAvatarDataUri("FN", "#0369a1"),
    defaultStartTime: "09:00",
    defaultEndTime: "18:00",
    lateToleranceMinutes: 10,
  },
  {
    id: "mock-kurir-04",
    name: "Siti Rahmawati",
    employeeId: "KR-105",
    area: "Depok · Margonda",
    avatarUrl: createAvatarDataUri("SR", "#6d28d9"),
    defaultStartTime: "08:00",
    defaultEndTime: "17:00",
    lateToleranceMinutes: 15,
  },
  {
    id: "mock-kurir-05",
    name: "Bagus Santoso",
    employeeId: "KR-106",
    area: "Bekasi · Summarecon",
    avatarUrl: createAvatarDataUri("BS", "#475569"),
    defaultStartTime: "14:00",
    defaultEndTime: "21:00",
    lateToleranceMinutes: 15,
  },
];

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

export function buildMockWeeklySchedules(
  mondayYmd: string,
  couriers: ScheduleCourierOption[] = MOCK_SCHEDULE_COURIERS,
): {
  shifts: WeeklyShiftItem[];
  leaves: WeeklyLeaveOverlay[];
} {
  const weekDates = getWeekDatesYmd(mondayYmd);
  const shifts: WeeklyShiftItem[] = [];
  const leaves: WeeklyLeaveOverlay[] = [];

  const list = couriers.length > 0 ? couriers : MOCK_SCHEDULE_COURIERS;

  list.forEach((courier, idx) => {
    // Senin - Jumat untuk mayoritas kurir, plus Sabtu untuk beberapa kurir
    const activeDayIndexes =
      idx % 2 === 0 ? [0, 1, 2, 3, 4] : [0, 1, 2, 4, 5];

    for (const dayIdx of activeDayIndexes) {
      const date = weekDates[dayIdx];
      if (!date) continue;

      const isEvening = idx === 4 || (idx === 2 && dayIdx === 4);
      shifts.push({
        shiftId: `mock-sch-${date}-${courier.id}`,
        courierId: courier.id,
        courierName: courier.name,
        employeeId: courier.employeeId,
        area: courier.area,
        date,
        startTime: isEvening
          ? "14:00"
          : (courier.defaultStartTime ?? "08:00"),
        endTime: isEvening ? "21:00" : (courier.defaultEndTime ?? "17:00"),
        toleranceMinutes: courier.lateToleranceMinutes ?? 15,
        status: "active",
        note: isEvening
          ? "Pick-up gelombang sore merchant prioritas."
          : dayIdx === 0
            ? "Briefing pagi + rute reguler."
            : null,
      });
    }
  });

  // Contoh izin disetujui di hari Rabu-Kamis untuk kurir ke-4 (bila ada)
  const leaveCourier = list[3] ?? list[0];
  if (leaveCourier && weekDates[2] && weekDates[3]) {
    leaves.push({
      id: `mock-lv-${weekDates[2]}-${leaveCourier.id}`,
      courierId: leaveCourier.id,
      courierName: leaveCourier.name,
      startDate: weekDates[2],
      endDate: weekDates[3],
      type: "sakit",
      status: "approved",
      reason: "Istirahat sesuai rekomendasi klinik.",
    });
  }

  return { shifts, leaves };
}
