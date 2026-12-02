import "server-only";
import crypto from "node:crypto";
import {
  buildDailySummary,
  buildDailyUserSummary,
  computeShiftMinutes,
  computeSlaFromClockIn,
  ensureRtdbSeeded,
  flattenAttendanceRecords,
  formatDateYmd,
  getStorageMode,
  normalizeSlaConfig,
  normalizeUser,
  resolveActiveShiftsByUser,
  RTDB_ROOT_NODES,
  rtdbGet,
  rtdbMultiUpdate,
  rtdbQueryByChildEqual,
  rtdbQueryByChildRange,
} from "@/lib/firebase-rtdb";
import { verifyAttendanceLocation } from "@/lib/location-verification";
import { hasPermission } from "@/lib/permissions";
import { createAuditLogEntry, writeAuditLog } from "@/services/auth.service";
import type { CourierWorkSettings } from "@/types/courier-settings";
import type {
  ActiveShiftRecord,
  AttendanceRecord,
  AttendanceResponse,
  CourierWithShift,
  DailySummaryRecord,
  DailyUserSummaryRecord,
  EnrichedAttendanceRecord,
  HealthResponse,
  KurirUser,
  RtdbSchema,
  SafeKurirUser,
  ShiftScheduleRecord,
  SlaConfig,
} from "@/types/kurir";
import type {
  AttendanceQueryInput,
  ClockActionInput,
  UpdateSlaConfigInput,
} from "@/validators/kurir";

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

function enrichRecord(
  record: AttendanceRecord,
  usersMap: Record<string, KurirUser>,
  slaConfig: SlaConfig,
): EnrichedAttendanceRecord {
  const courier = usersMap[record.userId];
  const baseDailyRate =
    typeof record.dailyRate === "number" && record.dailyRate > 0
      ? record.dailyRate
      : courier?.dailyRate || slaConfig.dailyRate;
  const dailyFee =
    baseDailyRate +
    (record.slaStatus === "on_time" ? slaConfig.onTimeIncentive : 0);

  return {
    ...record,
    courierName: record.courierName || courier?.name || "Unknown",
    employeeId: record.employeeId || courier?.employeeId || "-",
    position: courier?.position || "-",
    area: courier?.area || "-",
    avatarUrl: courier?.avatarUrl || "",
    durationHours: computeDurationHours(record.clockInAt, record.clockOutAt),
    status: record.clockOutAt ? "Selesai Shift" : "Sedang Bertugas",
    dailyFee,
  };
}

export async function getHealthStatus(): Promise<HealthResponse> {
  await ensureRtdbSeeded();
  await rtdbGet("slaConfig");
  return {
    ok: true,
    service: "KurirTracker Firebase RTDB",
    storageMode: getStorageMode(),
    rtdbNodes: [...RTDB_ROOT_NODES],
  };
}

export async function getSlaConfig(): Promise<SlaConfig> {
  await ensureRtdbSeeded();
  const raw = await rtdbGet<Partial<SlaConfig>>("slaConfig");
  return normalizeSlaConfig(raw);
}

/**
 * Memperbarui konfigurasi SLA (khusus Owner) beserta metadata pembaruan dan `auditLog`.
 */
export async function updateSlaConfig(
  actor: SafeKurirUser,
  patch: UpdateSlaConfigInput,
): Promise<{ slaConfig: SlaConfig } | { error: string; status: number }> {
  if (!hasPermission(actor.role, "slaConfig", "update")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat mengubah konfigurasi SLA.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const current = await getSlaConfig();
  const nowIso = new Date().toISOString();

  const nextDeadline =
    patch.clockInDeadline ?? patch.targetMasuk ?? current.clockInDeadline;
  const nextTolerance =
    patch.lateToleranceMinutes ??
    patch.toleransiMenit ??
    current.lateToleranceMinutes;

  const updated: SlaConfig = normalizeSlaConfig({
    ...current,
    ...patch,
    clockInDeadline: nextDeadline,
    targetMasuk: nextDeadline,
    lateToleranceMinutes: nextTolerance,
    toleransiMenit: nextTolerance,
    diperbaruiPada: nowIso,
    diperbaruiOleh: actor.id,
  });

  const auditEntry = createAuditLogEntry(
    actor.id,
    "sla_config_update",
    {
      before: current,
      after: updated,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    slaConfig: updated,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { slaConfig: updated };
}

export async function listCouriersWithLiveStatus(): Promise<
  CourierWithShift[]
> {
  await ensureRtdbSeeded();
  const [rawUsers, rawShifts] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<RtdbSchema["activeShifts"]>("activeShifts"),
  ]);

  const usersMap = normalizeUsersMap(rawUsers);
  const shiftsByUser = resolveActiveShiftsByUser(rawShifts, formatDateYmd());

  return Object.values(usersMap)
    .filter((u) => u.role === "kurir")
    .map((u) => ({
      ...u,
      activeShift: shiftsByUser[u.id] || null,
    }));
}

export async function listAttendanceRecords(
  requester: SafeKurirUser,
  filters: AttendanceQueryInput = {},
): Promise<AttendanceResponse> {
  await ensureRtdbSeeded();
  const canReadAny = hasPermission(requester.role, "attendance", "read-any");
  const targetUserId = !canReadAny
    ? requester.id
    : filters.courierId && filters.courierId !== "all"
      ? filters.courierId
      : null;

  const attendancePromise = targetUserId
    ? rtdbQueryByChildEqual<AttendanceRecord>(
        "attendance",
        "userId",
        targetUserId,
      )
    : filters.startDate || filters.endDate
      ? rtdbQueryByChildRange<AttendanceRecord>("attendance", "tanggal", {
          startAt: filters.startDate,
          endAt: filters.endDate,
        })
      : rtdbGet<RtdbSchema["attendance"]>("attendance");

  const [rawUsers, rawAttendance, slaConfig] = await Promise.all([
    canReadAny
      ? rtdbGet<Record<string, Record<string, unknown>>>("users")
      : Promise.resolve({ [requester.id]: requester as unknown as Record<string, unknown> }),
    attendancePromise,
    getSlaConfig(),
  ]);

  const usersMap = normalizeUsersMap(rawUsers);
  let rows = flattenAttendanceRecords(rawAttendance, usersMap, slaConfig);

  // Scoping kepemilikan berdasarkan RBAC
  if (!canReadAny) {
    rows = rows.filter((r) => r.userId === requester.id);
  } else if (filters.courierId && filters.courierId !== "all") {
    rows = rows.filter((r) => r.userId === filters.courierId);
  }

  // Simpan semua record yang berhak dibaca untuk kalkulasi ringkasan harian akurat
  const scopedBeforeActivity = rows.filter((r) => {
    if (filters.startDate && r.date < filters.startDate) return false;
    if (filters.endDate && r.date > filters.endDate) return false;
    return true;
  });

  let filteredRows = scopedBeforeActivity;
  if (filters.activity === "clock_in") {
    filteredRows = filteredRows.filter(
      (r) => Boolean(r.clockInAt) && !r.clockOutAt,
    );
  } else if (filters.activity === "clock_out") {
    filteredRows = filteredRows.filter((r) => Boolean(r.clockOutAt));
  }

  if (filters.locationStatus && filters.locationStatus !== "all") {
    filteredRows = filteredRows.filter(
      (r) =>
        (r.locationStatus ?? "unconfigured") === filters.locationStatus ||
        r.clockOutLocationStatus === filters.locationStatus,
    );
  }

  filteredRows.sort(
    (a, b) => new Date(b.clockInAt).getTime() - new Date(a.clockInAt).getTime(),
  );

  // Hitung ringkasan harian (agregat armada & per kurir)
  const recordsByDate = new Map<string, AttendanceRecord[]>();
  for (const r of scopedBeforeActivity) {
    const arr = recordsByDate.get(r.date) || [];
    arr.push(r);
    recordsByDate.set(r.date, arr);
  }

  const dailySummary: Record<string, DailySummaryRecord> = {};
  const dailySummaryByUser: Record<
    string,
    Record<string, DailyUserSummaryRecord>
  > = {};

  for (const [dateKey, dateRecords] of recordsByDate.entries()) {
    dailySummary[dateKey] = buildDailySummary(dateKey, dateRecords);
    dailySummaryByUser[dateKey] = {};
    const byUser = new Map<string, AttendanceRecord[]>();
    for (const r of dateRecords) {
      const arr = byUser.get(r.userId) || [];
      arr.push(r);
      byUser.set(r.userId, arr);
    }
    for (const [uid, uRecs] of byUser.entries()) {
      dailySummaryByUser[dateKey][uid] = buildDailyUserSummary(
        dateKey,
        uid,
        uRecs,
        slaConfig,
      );
    }
  }

  return {
    records: filteredRows.map((r) => enrichRecord(r, usersMap, slaConfig)),
    slaConfig,
    dailySummary,
    dailySummaryByUser,
  };
}

/**
 * Clock-In atomik: menulis `attendance/{attendanceId}`, `activeShifts/{tanggal}/{userId}`,
 * `dailySummary/{tanggal}/{userId}`, dan `auditLog/{logId}` dalam satu `rtdbMultiUpdate`.
 */
export async function performClockIn(
  user: SafeKurirUser,
  payload: ClockActionInput,
): Promise<
  { record: EnrichedAttendanceRecord } | { error: string; status: number }
> {
  if (!hasPermission(user.role, "attendance", "clock-in")) {
    return {
      error: "Peran Anda tidak diizinkan melakukan Clock-In.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const todayStr = formatDateYmd();
  const [rawUserAttendance, slaConfig, rawDaySchedules, rawSettings, existingTodayShift] =
    await Promise.all([
      rtdbQueryByChildEqual<AttendanceRecord>("attendance", "userId", user.id),
      getSlaConfig(),
      rtdbGet<Record<string, ShiftScheduleRecord>>(
        `shiftSchedules/${todayStr}`,
      ),
      rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${user.id}`),
      rtdbGet<ActiveShiftRecord>(`activeShifts/${todayStr}/${user.id}`),
    ]);

  const usersMap: Record<string, KurirUser> = { [user.id]: user };
  const allRecords = flattenAttendanceRecords(
    rawUserAttendance,
    usersMap,
    slaConfig,
  );

  const openShift =
    (existingTodayShift?.status === "working" ? existingTodayShift : null) ||
    allRecords.find((r) => r.userId === user.id && !r.clockOutAt);
  if (openShift) {
    return {
      error: "Anda sudah Clock-In dan belum Clock-Out.",
      status: 409,
    };
  }

  // Cocokkan dengan jadwal shift aktif hari ini (tidak memblokir bila tanpa jadwal)
  const activeSchedule = Object.values(rawDaySchedules || {}).find(
    (sch) =>
      sch &&
      typeof sch === "object" &&
      sch.courierId === user.id &&
      sch.status !== "cancelled",
  );
  const isUnscheduled = !activeSchedule;
  const matchedScheduleId = activeSchedule?.shiftId ?? null;

  const effectiveSlaConfig: SlaConfig = activeSchedule
    ? {
        ...slaConfig,
        clockInDeadline: activeSchedule.startTime,
        targetMasuk: activeSchedule.startTime,
        lateToleranceMinutes:
          typeof activeSchedule.toleranceMinutes === "number"
            ? activeSchedule.toleranceMinutes
            : slaConfig.lateToleranceMinutes,
        toleransiMenit:
          typeof activeSchedule.toleranceMinutes === "number"
            ? activeSchedule.toleranceMinutes
            : slaConfig.toleransiMenit,
      }
    : slaConfig;

  const nowIso = new Date().toISOString();
  const { slaStatus, lateMinutes } = computeSlaFromClockIn(
    nowIso,
    effectiveSlaConfig,
  );
  const lat = Number(payload.lat.toFixed(6));
  const lng = Number(payload.lng.toFixed(6));
  const accuracy = payload.accuracy != null ? Math.round(payload.accuracy) : 10;
  const address =
    payload.addressLabel || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  const attendanceId = `att_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const shiftId = `shift_${todayStr}_${user.id}`;
  const dailyRate = user.dailyRate > 0 ? user.dailyRate : slaConfig.dailyRate;
  const hourlyRate =
    user.tarifPerJam > 0
      ? user.tarifPerJam
      : Math.round(dailyRate / Math.max(slaConfig.targetShiftHours, 1));

  const locationCheck = verifyAttendanceLocation({
    lat,
    lng,
    accuracy,
    purpose: "clock-in",
    checkpoints: rawSettings?.checkpoints || [],
    workLocation: rawSettings?.workLocation ?? null,
    locationUnavailable: Boolean(payload.locationUnavailable),
  });

  if (locationCheck.locationStatus === "outside_radius") {
    return {
      error:
        locationCheck.reason ||
        "Lokasi Anda berada di luar area penempatan kerja. Pastikan geo-tagging sesuai sebelum Clock-In.",
      status: 422,
    };
  }
  if (locationCheck.locationStatus === "location_unavailable") {
    return {
      error:
        locationCheck.reason ||
        "Lokasi GPS tidak tersedia atau akurasi kurang baik. Aktifkan GPS presisi tinggi sebelum Clock-In.",
      status: 422,
    };
  }

  const record: AttendanceRecord = {
    id: attendanceId,
    userId: user.id,
    date: todayStr,
    tanggal: todayStr,
    waktu: nowIso,
    tipe: "clock_in",
    shiftId,
    clockInAt: nowIso,
    clockInLat: lat,
    clockInLng: lng,
    clockInAccuracy: accuracy,
    clockInAddress: address,
    clockInPhoto: payload.photoDataUrl,
    clockOutAt: null,
    clockOutLat: null,
    clockOutLng: null,
    clockOutAccuracy: null,
    clockOutAddress: null,
    clockOutPhoto: null,
    koordinat: { lat, lng, akurasi: accuracy },
    slaStatus,
    statusSla: slaStatus,
    lateMinutes,
    courierName: user.name,
    employeeId: user.employeeId,
    hourlyRate,
    dailyRate,
    checkpointId: locationCheck.checkpointId,
    checkpointName: locationCheck.checkpointName,
    clockInDistanceMeters: locationCheck.distanceMeters,
    checkpointRadiusMeters: locationCheck.checkpointRadiusMeters,
    locationStatus: locationCheck.locationStatus,
    locationNote: payload.locationNote?.trim() || locationCheck.reason,
    matchedScheduleId,
    isUnscheduled,
  };

  const activeShift: ActiveShiftRecord = {
    shiftId,
    userId: user.id,
    status: "working",
    recordId: record.id,
    date: todayStr,
    clockInAt: nowIso,
    clockOutAt: null,
    attendanceMasukId: record.id,
    attendanceKeluarId: null,
    totalMenit: 0,
    statusSla: slaStatus,
    slaStatus,
    lastLat: lat,
    lastLng: lng,
    lastAddress: address,
    updatedAt: nowIso,
  };

  const userTodayRecords = [
    ...allRecords.filter((r) => r.userId === user.id && r.date === todayStr),
    record,
  ];
  const userDailySummary = buildDailyUserSummary(
    todayStr,
    user.id,
    userTodayRecords,
    slaConfig,
  );

  const auditEntry = createAuditLogEntry(
    user.id,
    "clock_in",
    {
      attendanceId: record.id,
      shiftId,
      date: todayStr,
      slaStatus,
      lateMinutes,
      lat,
      lng,
      matchedScheduleId,
      isUnscheduled,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`attendance/${record.id}`]: record,
    [`activeShifts/${todayStr}/${user.id}`]: activeShift,
    [`dailySummary/${todayStr}/${user.id}`]: userDailySummary,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { record: enrichRecord(record, usersMap, slaConfig) };
}

/**
 * Clock-Out atomik: memperbarui `attendance/{attendanceId}`, `activeShifts/{tanggal}/{userId}`,
 * `dailySummary/{tanggal}/{userId}`, dan mencatat `auditLog/{logId}` dalam satu `rtdbMultiUpdate`.
 */
export async function performClockOut(
  user: SafeKurirUser,
  payload: ClockActionInput,
): Promise<
  { record: EnrichedAttendanceRecord } | { error: string; status: number }
> {
  if (!hasPermission(user.role, "attendance", "clock-out")) {
    return {
      error: "Peran Anda tidak diizinkan melakukan Clock-Out.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const [rawUserAttendance, slaConfig, rawSettings] = await Promise.all([
    rtdbQueryByChildEqual<AttendanceRecord>("attendance", "userId", user.id),
    getSlaConfig(),
    rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${user.id}`),
  ]);

  const usersMap: Record<string, KurirUser> = { [user.id]: user };
  const allRecords = flattenAttendanceRecords(
    rawUserAttendance,
    usersMap,
    slaConfig,
  );
  allRecords.sort(
    (a, b) => new Date(b.clockInAt).getTime() - new Date(a.clockInAt).getTime(),
  );

  const openShift = allRecords.find(
    (r) => r.userId === user.id && !r.clockOutAt,
  );
  if (!openShift) {
    return {
      error: "Tidak ada sesi Clock-In aktif. Silakan Clock-In terlebih dahulu.",
      status: 400,
    };
  }

  const nowIso = new Date().toISOString();
  const lat = Number(payload.lat.toFixed(6));
  const lng = Number(payload.lng.toFixed(6));
  const accuracy = payload.accuracy != null ? Math.round(payload.accuracy) : 10;
  const address =
    payload.addressLabel || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  const totalMenit = computeShiftMinutes(openShift.clockInAt, nowIso);

  const locationCheck = verifyAttendanceLocation({
    lat,
    lng,
    accuracy,
    purpose: "clock-out",
    checkpoints: rawSettings?.checkpoints || [],
    workLocation: rawSettings?.workLocation ?? null,
    locationUnavailable: Boolean(payload.locationUnavailable),
  });

  if (locationCheck.locationStatus === "outside_radius") {
    return {
      error:
        locationCheck.reason ||
        "Lokasi Anda berada di luar area penempatan kerja. Pastikan geo-tagging sesuai sebelum Clock-Out.",
      status: 422,
    };
  }
  if (locationCheck.locationStatus === "location_unavailable") {
    return {
      error:
        locationCheck.reason ||
        "Lokasi GPS tidak tersedia atau akurasi kurang baik. Aktifkan GPS presisi tinggi sebelum Clock-Out.",
      status: 422,
    };
  }

  const updatedRecord: AttendanceRecord = {
    ...openShift,
    clockOutAt: nowIso,
    clockOutLat: lat,
    clockOutLng: lng,
    clockOutAccuracy: accuracy,
    clockOutAddress: address,
    clockOutPhoto: payload.photoDataUrl,
    clockOutCheckpointId: locationCheck.checkpointId,
    clockOutCheckpointName: locationCheck.checkpointName,
    clockOutDistanceMeters: locationCheck.distanceMeters,
    clockOutCheckpointRadiusMeters: locationCheck.checkpointRadiusMeters,
    clockOutLocationStatus: locationCheck.locationStatus,
    locationNote: payload.locationNote?.trim() || openShift.locationNote,
    waktu: nowIso,
    tipe: "clock_out",
    koordinat: { lat, lng, akurasi: accuracy },
  };

  const activeShift: ActiveShiftRecord = {
    shiftId: updatedRecord.shiftId,
    userId: user.id,
    status: "completed",
    recordId: updatedRecord.id,
    date: updatedRecord.date,
    clockInAt: updatedRecord.clockInAt,
    clockOutAt: nowIso,
    attendanceMasukId: updatedRecord.id,
    attendanceKeluarId: updatedRecord.id,
    totalMenit,
    statusSla: updatedRecord.slaStatus,
    slaStatus: updatedRecord.slaStatus,
    lastLat: lat,
    lastLng: lng,
    lastAddress: address,
    updatedAt: nowIso,
  };

  const userSameDayRecords = allRecords
    .filter((r) => r.userId === user.id && r.date === updatedRecord.date)
    .map((r) => (r.id === updatedRecord.id ? updatedRecord : r));
  const userDailySummary = buildDailyUserSummary(
    updatedRecord.date,
    user.id,
    userSameDayRecords,
    slaConfig,
  );

  const auditEntry = createAuditLogEntry(
    user.id,
    "clock_out",
    {
      attendanceId: updatedRecord.id,
      shiftId: updatedRecord.shiftId,
      date: updatedRecord.date,
      totalMenit,
      lat,
      lng,
    },
    nowIso,
  );

  const updates: Record<string, unknown> = {
    [`attendance/${updatedRecord.id}`]: updatedRecord,
    [`activeShifts/${updatedRecord.date}/${user.id}`]: activeShift,
    [`dailySummary/${updatedRecord.date}/${user.id}`]: userDailySummary,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  };

  await rtdbMultiUpdate(updates);

  return { record: enrichRecord(updatedRecord, usersMap, slaConfig) };
}

export function csvEscape(val: unknown): string {
  const raw = val == null ? "" : String(val);
  // Mitigasi formula injection untuk teks yang diawali =, +, @ (tanpa merusak angka negatif koordinat)
  const safe = /^[=+@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildAttendanceCsv(
  records: EnrichedAttendanceRecord[],
): string {
  const headers = [
    "Tanggal",
    "ID Kurir",
    "Nama Kurir",
    "Posisi",
    "Clock-In",
    "Clock-In Lat",
    "Clock-In Lng",
    "Clock-In Lokasi",
    "Clock-Out",
    "Clock-Out Lat",
    "Clock-Out Lng",
    "Clock-Out Lokasi",
    "Durasi (Jam)",
    "SLA Status",
    "Telat (Menit)",
    "Status",
    "Subtotal Invoicing (IDR)",
  ];

  const lines = [headers.map(csvEscape).join(",")];
  for (const r of records) {
    lines.push(
      [
        r.date,
        r.employeeId,
        r.courierName,
        r.position,
        r.clockInAt || "",
        r.clockInLat ?? "",
        r.clockInLng ?? "",
        r.clockInAddress || "",
        r.clockOutAt || "",
        r.clockOutLat ?? "",
        r.clockOutLng ?? "",
        r.clockOutAddress || "",
        r.durationHours ?? "",
        r.slaStatus === "on_time" ? "Tepat Waktu" : "Terlambat",
        r.lateMinutes,
        r.status,
        r.dailyFee,
      ]
        .map(csvEscape)
        .join(","),
    );
  }

  return "\uFEFF" + lines.join("\r\n");
}

export async function exportAttendanceCsvForOwner(
  owner: SafeKurirUser,
  filters: AttendanceQueryInput = {},
): Promise<
  | { csv: string; filename: string; rowCount: number }
  | { error: string; status: number }
> {
  if (!hasPermission(owner.role, "reports", "export-csv")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat mengekspor laporan CSV.",
      status: 403,
    };
  }

  const { records } = await listAttendanceRecords(owner, filters);
  const csv = buildAttendanceCsv(records);
  const safeStart = filters.startDate || "all";
  const safeEnd = filters.endDate || "all";
  const filename = `kurirtracker-invoice-${safeStart}-to-${safeEnd}.csv`;

  await writeAuditLog(owner.id, "export_csv", {
    rowCount: records.length,
    filters,
    filename,
  });

  return { csv, filename, rowCount: records.length };
}
