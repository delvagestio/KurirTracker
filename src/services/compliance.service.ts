import "server-only";
import {
  computeComplianceSummary,
  evaluateCourierCompliance,
  getWibNowParts,
} from "@/lib/compliance-engine";
import {
  ensureRtdbSeeded,
  flattenAttendanceRecords,
  normalizeSlaConfig,
  normalizeUser,
  rtdbGet,
} from "@/lib/firebase-rtdb";
import { hasPermission } from "@/lib/permissions";
import type {
  ComplianceAttendanceInfo,
  ComplianceBoardItem,
  ComplianceBoardResponse,
  ComplianceLeaveInfo,
  ComplianceScheduleInfo,
} from "@/types/compliance";
import type {
  AttendanceRecord,
  KurirUser,
  LeaveRequestRecord,
  SafeKurirUser,
  ShiftScheduleRecord,
  SlaConfig,
} from "@/types/kurir";
import type { ComplianceQueryInput } from "@/validators/kurir";

function computeDurationHours(
  clockInAt: string,
  clockOutAt: string | null,
): number | null {
  if (!clockInAt || !clockOutAt) return null;
  const diffMs = new Date(clockOutAt).getTime() - new Date(clockInAt).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return null;
  return Number((diffMs / 3600000).toFixed(2));
}

function normalizeUsersMap(
  rawUsers: Record<string, Record<string, unknown>> | null | undefined,
): Record<string, KurirUser> {
  const result: Record<string, KurirUser> = {};
  for (const [uid, raw] of Object.entries(rawUsers || {})) {
    if (!raw || typeof raw !== "object") continue;
    const normalized = normalizeUser(raw, uid);
    result[normalized.id] = normalized;
  }
  return result;
}

function resolveActiveSchedulesByCourier(
  rawDaySchedules: Record<string, ShiftScheduleRecord> | null | undefined,
): Map<string, ShiftScheduleRecord> {
  const map = new Map<string, ShiftScheduleRecord>();
  if (!rawDaySchedules || typeof rawDaySchedules !== "object") return map;

  for (const [key, item] of Object.entries(rawDaySchedules)) {
    if (!item || typeof item !== "object") continue;
    if (item.status === "cancelled") continue;
    const courierId = item.courierId || key;
    if (!courierId) continue;
    map.set(courierId, {
      ...item,
      shiftId: item.shiftId || key,
      courierId,
    });
  }
  return map;
}

function resolveApprovedLeavesByCourier(
  rawLeaveRequests:
    | Record<string, Record<string, LeaveRequestRecord>>
    | null
    | undefined,
  dateYmd: string,
): Map<string, LeaveRequestRecord> {
  const map = new Map<string, LeaveRequestRecord>();
  if (!rawLeaveRequests || typeof rawLeaveRequests !== "object") return map;

  for (const [courierId, requests] of Object.entries(rawLeaveRequests)) {
    if (!requests || typeof requests !== "object") continue;
    for (const [reqId, req] of Object.entries(requests)) {
      if (!req || typeof req !== "object") continue;
      if (req.status !== "approved") continue;
      if (req.startDate <= dateYmd && dateYmd <= req.endDate) {
        map.set(req.courierId || courierId, {
          ...req,
          id: req.id || reqId,
          courierId: req.courierId || courierId,
        });
      }
    }
  }
  return map;
}

function resolveAttendanceByCourierForDate(
  records: AttendanceRecord[],
  dateYmd: string,
): Map<string, AttendanceRecord> {
  const map = new Map<string, AttendanceRecord>();
  for (const rec of records) {
    if (rec.date !== dateYmd) continue;
    const existing = map.get(rec.userId);
    if (!existing || rec.clockInAt > existing.clockInAt) {
      map.set(rec.userId, rec);
    }
  }
  return map;
}

/**
 * Mengambil Papan Kesesuaian Jadwal untuk tanggal tertentu (khusus Owner).
 * Menggabungkan data `users`, `shiftSchedules/{date}`, `attendance`, `leaveRequests`, dan `slaConfig`.
 */
export async function getComplianceBoard(
  actor: SafeKurirUser,
  query: ComplianceQueryInput = {},
): Promise<
  | { board: ComplianceBoardResponse }
  | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "attendance", "read-any")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat mengakses Papan Kesesuaian Jadwal.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();

  const wibNow = getWibNowParts();
  const targetDate = query.date || wibNow.dateYmd;

  const [
    rawUsers,
    rawAttendance,
    rawSla,
    rawDaySchedules,
    rawLeaveRequests,
  ] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, unknown>>("attendance"),
    rtdbGet<Partial<SlaConfig>>("slaConfig"),
    rtdbGet<Record<string, ShiftScheduleRecord>>(
      `shiftSchedules/${targetDate}`,
    ),
    rtdbGet<Record<string, Record<string, LeaveRequestRecord>>>(
      "leaveRequests",
    ),
  ]);

  const usersMap = normalizeUsersMap(rawUsers);
  const slaConfig = normalizeSlaConfig(rawSla);
  const defaultTolerance =
    slaConfig.lateToleranceMinutes ?? slaConfig.toleransiMenit ?? 15;

  const allAttendance = flattenAttendanceRecords(rawAttendance);
  const attendanceByCourier = resolveAttendanceByCourierForDate(
    allAttendance,
    targetDate,
  );
  const scheduleByCourier = resolveActiveSchedulesByCourier(rawDaySchedules);
  const leaveByCourier = resolveApprovedLeavesByCourier(
    rawLeaveRequests,
    targetDate,
  );

  // Kumpulkan seluruh courierId yang relevan pada tanggal ini:
  // punya jadwal aktif, punya absensi, atau punya izin disetujui.
  const candidateCourierIds = new Set<string>();
  for (const cid of scheduleByCourier.keys()) candidateCourierIds.add(cid);
  for (const cid of attendanceByCourier.keys()) candidateCourierIds.add(cid);
  for (const cid of leaveByCourier.keys()) candidateCourierIds.add(cid);

  const items: ComplianceBoardItem[] = [];

  for (const courierId of candidateCourierIds) {
    if (query.courierId && query.courierId !== courierId) continue;

    const courier = usersMap[courierId];
    const scheduleRec = scheduleByCourier.get(courierId) ?? null;
    const attendanceRec = attendanceByCourier.get(courierId) ?? null;
    const leaveRec = leaveByCourier.get(courierId) ?? null;

    const evaluated = evaluateCourierCompliance({
      date: targetDate,
      nowWibDate: wibNow.dateYmd,
      nowWibMinutes: wibNow.minutesOfDay,
      schedule: scheduleRec
        ? {
            startTime: scheduleRec.startTime,
            endTime: scheduleRec.endTime,
            toleranceMinutes: scheduleRec.toleranceMinutes,
          }
        : null,
      attendance: attendanceRec ? { clockInAt: attendanceRec.clockInAt } : null,
      approvedLeave: leaveRec ? { type: leaveRec.type } : null,
      defaultToleranceMinutes: defaultTolerance,
    });

    if (!evaluated) continue;

    const scheduleInfo: ComplianceScheduleInfo | null = scheduleRec
      ? {
          id: scheduleRec.shiftId,
          date: scheduleRec.date || targetDate,
          startTime: scheduleRec.startTime,
          endTime: scheduleRec.endTime,
          toleranceMinutes:
            typeof scheduleRec.toleranceMinutes === "number"
              ? scheduleRec.toleranceMinutes
              : defaultTolerance,
          note: scheduleRec.note ?? null,
        }
      : null;

    const attendanceInfo: ComplianceAttendanceInfo | null = attendanceRec
      ? {
          id: attendanceRec.id,
          clockInAt: attendanceRec.clockInAt,
          clockOutAt: attendanceRec.clockOutAt,
          clockInAddress: attendanceRec.clockInAddress || "-",
          clockOutAddress: attendanceRec.clockOutAddress ?? null,
          clockInLat: attendanceRec.clockInLat,
          clockInLng: attendanceRec.clockInLng,
          clockInAccuracy: attendanceRec.clockInAccuracy ?? 0,
          clockInPhoto: attendanceRec.clockInPhoto || null,
          lateMinutes: evaluated.lateMinutes,
          durationHours: computeDurationHours(
            attendanceRec.clockInAt,
            attendanceRec.clockOutAt,
          ),
          checkpointName: attendanceRec.checkpointName ?? null,
          distanceMeters: attendanceRec.clockInDistanceMeters ?? null,
          checkpointRadiusMeters: attendanceRec.checkpointRadiusMeters ?? null,
          locationStatus: attendanceRec.locationStatus ?? "unconfigured",
        }
      : null;

    const reviewerName = leaveRec?.reviewedBy
      ? usersMap[leaveRec.reviewedBy]?.name || leaveRec.reviewedBy
      : "Owner";

    const leaveInfo: ComplianceLeaveInfo | null = leaveRec
      ? {
          id: leaveRec.id,
          type: leaveRec.type,
          startDate: leaveRec.startDate,
          endDate: leaveRec.endDate,
          reason: leaveRec.reason,
          status: "approved",
          approvedBy: reviewerName,
          approvedAt: leaveRec.reviewedAt || leaveRec.updatedAt,
          reviewNote: leaveRec.reviewNote ?? null,
        }
      : null;

    const item: ComplianceBoardItem = {
      id: `cmp-${targetDate}-${courierId}`,
      courierId,
      courierName: courier?.name || attendanceRec?.courierName || "Kurir",
      employeeId: courier?.employeeId || attendanceRec?.employeeId || "-",
      area: courier?.area || "-",
      vehicle: courier?.vehicle || "-",
      avatarUrl: courier?.avatarUrl || "/logo-icon.png",
      phone: courier?.phone || "-",
      date: targetDate,
      status: evaluated.status,
      statusReason: evaluated.statusReason,
      schedule: scheduleInfo,
      attendance: attendanceInfo,
      leave: leaveInfo,
    };

    items.push(item);
  }

  // Hitung ringkasan sebelum filter status agar angka KPI tetap mencerminkan total tanggal itu
  const summary = computeComplianceSummary(items);
  const filteredItems = query.status
    ? items.filter((item) => item.status === query.status)
    : items;

  filteredItems.sort((a, b) =>
    a.courierName.localeCompare(b.courierName, "id"),
  );

  return {
    board: {
      date: targetDate,
      updatedAt: new Date().toISOString(),
      isMock: false,
      summary,
      items: filteredItems,
    },
  };
}

/**
 * Mengambil detail penelusuran kesesuaian untuk satu kurir pada tanggal tertentu (khusus Owner).
 */
export async function getCourierComplianceDetail(
  actor: SafeKurirUser,
  courierId: string,
  date?: string,
): Promise<
  | { date: string; item: ComplianceBoardItem }
  | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "attendance", "read-any")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat menelusuri detail kurir.",
      status: 403,
    };
  }

  const trimmedId = courierId.trim();
  if (!trimmedId) {
    return { error: "ID kurir wajib diisi.", status: 422 };
  }

  const result = await getComplianceBoard(actor, {
    date,
    courierId: trimmedId,
  });
  if ("error" in result) return result;

  const matched = result.board.items.find(
    (item) => item.courierId === trimmedId,
  );
  if (matched) {
    return { date: result.board.date, item: matched };
  }

  // Jika kurir terdaftar di `users` namun tidak punya jadwal/absensi/izin pada tanggal tersebut
  const rawUser = await rtdbGet<Record<string, unknown>>(
    `users/${trimmedId}`,
  );
  if (!rawUser || typeof rawUser !== "object") {
    return {
      error: "Kurir tidak ditemukan.",
      status: 404,
    };
  }

  const courier = normalizeUser(rawUser, trimmedId);
  return {
    date: result.board.date,
    item: {
      id: `cmp-${result.board.date}-${courier.id}`,
      courierId: courier.id,
      courierName: courier.name,
      employeeId: courier.employeeId,
      area: courier.area || "-",
      vehicle: courier.vehicle || "-",
      avatarUrl: courier.avatarUrl || "/logo-icon.png",
      phone: courier.phone || "-",
      date: result.board.date,
      status: "scheduled",
      statusReason:
        "Tidak ada jadwal shift, catatan absensi, maupun izin disetujui pada tanggal ini.",
      schedule: null,
      attendance: null,
      leave: null,
    },
  };
}
