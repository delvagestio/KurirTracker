import { addDaysYmd } from "@/lib/mock-schedules";
import type { LeaveRequestType } from "@/types/kurir";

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
  isMock: boolean;
}

/**
 * Menghasilkan data tiruan Jadwal Saya (hari ini + 7 hari ke depan) untuk tampilan kurir.
 */
export function buildMockCourierSchedule(
  todayYmd: string,
  courierArea = "Jakarta Selatan · Hub Kemang",
): CourierScheduleBundle {
  const today: CourierScheduleDayItem = {
    id: `my-day-${todayYmd}`,
    date: todayYmd,
    status: "scheduled",
    shift: {
      shiftId: `sch-${todayYmd}-self`,
      startTime: "08:00",
      endTime: "17:00",
      toleranceMinutes: 15,
      note: "Prioritas paket same-day area Kemang & Cipete. Pastikan verifikasi selfie di gerbang utama.",
      area: courierArea,
    },
    leave: null,
  };

  const upcoming: CourierScheduleDayItem[] = [
    {
      id: `my-day-${addDaysYmd(todayYmd, 1)}`,
      date: addDaysYmd(todayYmd, 1),
      status: "scheduled",
      shift: {
        shiftId: `sch-${addDaysYmd(todayYmd, 1)}-self`,
        startTime: "08:00",
        endTime: "17:00",
        toleranceMinutes: 15,
        note: "Rute reguler klaster Kemang Utara.",
        area: courierArea,
      },
      leave: null,
    },
    {
      id: `my-day-${addDaysYmd(todayYmd, 2)}`,
      date: addDaysYmd(todayYmd, 2),
      status: "scheduled",
      shift: {
        shiftId: `sch-${addDaysYmd(todayYmd, 2)}-self`,
        startTime: "14:00",
        endTime: "21:00",
        toleranceMinutes: 15,
        note: "Shift sore pick-up merchant prioritas.",
        area: courierArea,
      },
      leave: null,
    },
    {
      id: `my-day-${addDaysYmd(todayYmd, 3)}`,
      date: addDaysYmd(todayYmd, 3),
      status: "on_leave",
      shift: null,
      leave: {
        id: `lv-${addDaysYmd(todayYmd, 3)}-self`,
        type: "cuti",
        startDate: addDaysYmd(todayYmd, 3),
        endDate: addDaysYmd(todayYmd, 3),
        reason: "Keperluan keluarga terencana.",
        reviewNote: "Disetujui oleh Owner.",
      },
    },
    {
      id: `my-day-${addDaysYmd(todayYmd, 4)}`,
      date: addDaysYmd(todayYmd, 4),
      status: "scheduled",
      shift: {
        shiftId: `sch-${addDaysYmd(todayYmd, 4)}-self`,
        startTime: "08:00",
        endTime: "17:00",
        toleranceMinutes: 15,
        note: null,
        area: courierArea,
      },
      leave: null,
    },
    {
      id: `my-day-${addDaysYmd(todayYmd, 5)}`,
      date: addDaysYmd(todayYmd, 5),
      status: "off",
      shift: null,
      leave: null,
    },
    {
      id: `my-day-${addDaysYmd(todayYmd, 6)}`,
      date: addDaysYmd(todayYmd, 6),
      status: "scheduled",
      shift: {
        shiftId: `sch-${addDaysYmd(todayYmd, 6)}-self`,
        startTime: "08:00",
        endTime: "15:00",
        toleranceMinutes: 15,
        note: "Shift Sabtu setengah hari.",
        area: courierArea,
      },
      leave: null,
    },
  ];

  return { today, upcoming, isMock: true };
}
