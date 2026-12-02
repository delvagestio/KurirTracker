import type {
  ComplianceBoardItem,
  ComplianceStatus,
  ComplianceSummaryCounts,
} from "@/types/compliance";

export function parseHmToMinutes(timeHm: string): number {
  const [hStr, mStr] = timeHm.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function getWibMinutesFromIso(iso: string): number {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 0;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = Number.parseInt(
    parts.find((p) => p.type === "hour")?.value ?? "0",
    10,
  );
  const minute = Number.parseInt(
    parts.find((p) => p.type === "minute")?.value ?? "0",
    10,
  );
  return hour * 60 + minute;
}

export function getWibNowParts(now: Date = new Date()): {
  dateYmd: string;
  minutesOfDay: number;
} {
  const dateYmd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return {
    dateYmd,
    minutesOfDay: getWibMinutesFromIso(now.toISOString()),
  };
}

export function formatMinutesToHm(minutes: number): string {
  const clamped = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export interface EvaluateComplianceInput {
  date: string; // YYYY-MM-DD
  nowWibDate: string; // YYYY-MM-DD
  nowWibMinutes: number;
  schedule: {
    startTime: string;
    endTime: string;
    toleranceMinutes?: number | null;
  } | null;
  attendance: {
    clockInAt: string;
  } | null;
  approvedLeave: {
    type: "izin" | "cuti" | "sakit";
  } | null;
  defaultToleranceMinutes: number;
}

export interface EvaluateComplianceResult {
  status: ComplianceStatus;
  lateMinutes: number;
  statusReason: string;
}

/**
 * Menghitung status kesesuaian jadwal seorang kurir pada tanggal tertentu
 * berdasarkan kombinasi jadwal shift aktif, catatan absensi, dan izin disetujui.
 */
export function evaluateCourierCompliance(
  input: EvaluateComplianceInput,
): EvaluateComplianceResult | null {
  const {
    date,
    nowWibDate,
    nowWibMinutes,
    schedule,
    attendance,
    approvedLeave,
    defaultToleranceMinutes,
  } = input;

  // 1. Izin disetujui tanpa absensi -> status "on_leave"
  if (approvedLeave && !attendance) {
    return {
      status: "on_leave",
      lateMinutes: 0,
      statusReason:
        "Izin disetujui oleh owner untuk tanggal ini sehingga tidak dihitung tidak hadir.",
    };
  }

  // 2. Tidak ada jadwal shift aktif
  if (!schedule) {
    if (attendance) {
      const clockInHm = formatMinutesToHm(
        getWibMinutesFromIso(attendance.clockInAt),
      );
      return {
        status: "unscheduled",
        lateMinutes: 0,
        statusReason: `Kurir mencatat clock-in pada ${clockInHm} WIB meski tidak memiliki jadwal shift pada tanggal ini.`,
      };
    }
    return null;
  }

  const tolerance =
    typeof schedule.toleranceMinutes === "number" &&
    Number.isFinite(schedule.toleranceMinutes)
      ? schedule.toleranceMinutes
      : defaultToleranceMinutes;
  const startMinutes = parseHmToMinutes(schedule.startTime);
  const endMinutes = parseHmToMinutes(schedule.endTime);
  const cutoffMinutes = startMinutes + tolerance;

  // 3. Ada jadwal shift aktif DAN ada absensi
  if (attendance) {
    const clockInMinutes = getWibMinutesFromIso(attendance.clockInAt);
    const clockInHm = formatMinutesToHm(clockInMinutes);
    const cutoffHm = formatMinutesToHm(cutoffMinutes);
    const leaveWarning = approvedLeave
      ? " (Catatan: juga terdapat izin disetujui pada tanggal ini)."
      : ".";

    if (clockInMinutes <= cutoffMinutes) {
      return {
        status: "present",
        lateMinutes: 0,
        statusReason: `Clock-in ${clockInHm} WIB (dalam batas toleransi ${tolerance} menit dari ${schedule.startTime})${leaveWarning}`,
      };
    }

    const lateMinutes = Math.max(1, clockInMinutes - startMinutes);
    const overTolerance = Math.max(1, clockInMinutes - cutoffMinutes);
    return {
      status: "late",
      lateMinutes,
      statusReason: `Clock-in ${clockInHm} WIB (terlambat ${overTolerance} menit melewati batas toleransi ${cutoffHm})${leaveWarning}`,
    };
  }

  // 4. Ada jadwal shift aktif, belum ada absensi, dan tidak ada izin disetujui
  if (date > nowWibDate) {
    return {
      status: "scheduled",
      lateMinutes: 0,
      statusReason: `Shift dijadwalkan (${schedule.startTime} – ${schedule.endTime} WIB) dan belum dimulai.`,
    };
  }

  if (date < nowWibDate) {
    return {
      status: "absent",
      lateMinutes: 0,
      statusReason: `Shift (${schedule.startTime} – ${schedule.endTime} WIB) sudah berakhir tanpa catatan absensi dan tanpa izin disetujui.`,
    };
  }

  // Tanggal sama dengan hari ini (WIB)
  if (nowWibMinutes < startMinutes) {
    return {
      status: "scheduled",
      lateMinutes: 0,
      statusReason: `Shift dijadwalkan mulai pukul ${schedule.startTime} WIB dan belum dimulai.`,
    };
  }

  if (nowWibMinutes < endMinutes) {
    return {
      status: "not_clocked_in",
      lateMinutes: 0,
      statusReason: `Shift sedang berjalan sejak ${schedule.startTime} WIB namun kurir belum melakukan clock-in.`,
    };
  }

  return {
    status: "absent",
    lateMinutes: 0,
    statusReason: `Shift (${schedule.startTime} – ${schedule.endTime} WIB) sudah selesai tanpa absensi dan tanpa izin disetujui.`,
  };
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

/**
 * Menyaring dan mengurutkan catatan absensi di luar jadwal untuk sorotan peninjauan owner.
 */
export function detectUnscheduledAttendance(
  items: ComplianceBoardItem[],
): ComplianceBoardItem[] {
  return items
    .filter((item) => item.status === "unscheduled")
    .sort((a, b) => {
      const aTime = a.attendance?.clockInAt ?? "";
      const bTime = b.attendance?.clockInAt ?? "";
      return bTime.localeCompare(aTime);
    });
}

/**
 * Menentukan status harian untuk tampilan "Jadwal Saya" kurir:
 * izin disetujui mengungguli jadwal shift pada tanggal yang sama.
 */
export function resolveCourierDayStatus(params: {
  hasActiveShift: boolean;
  hasApprovedLeave: boolean;
}): "scheduled" | "on_leave" | "off" {
  if (params.hasApprovedLeave) return "on_leave";
  if (params.hasActiveShift) return "scheduled";
  return "off";
}
