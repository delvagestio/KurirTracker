import "server-only";
import crypto from "node:crypto";
import {
  buildDailySummary,
  buildDailyUserSummary,
  computeShiftMinutes,
  computeSlaFromClockIn,
  DEFAULT_SHIFT_RULES,
  ensureRtdbSeeded,
  flattenAttendanceRecords,
  formatDateYmd,
  getStorageMode,
  normalizeCheckpointLogRecord,
  normalizeUser,
  resolveActiveShiftsByUser,
  RTDB_ROOT_NODES,
  rtdbGet,
  rtdbMultiUpdate,
  rtdbQueryByChildEqual,
  rtdbQueryByChildRange,
} from "@/lib/firebase-rtdb";
import {
  calculateSegmentDistance,
  checkpointBelongsToShift,
  formatDistanceKm,
  isShiftOnWibDate,
} from "@/lib/geo-distance";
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
  InvoiceRecord,
  KurirUser,
  RouteLegSummary,
  RtdbSchema,
  SafeKurirUser,
  ShiftScheduleRecord,
} from "@/types/kurir";
import type {
  AttendanceQueryInput,
  ClockActionInput,
  CreateInvoiceInput,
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

export function enrichAttendanceRecord(
  record: AttendanceRecord,
  usersMap: Record<string, KurirUser>,
  stripPhotos = false,
): EnrichedAttendanceRecord {
  const courier = usersMap[record.userId];
  const dailyFee =
    typeof record.dailyRate === "number" && record.dailyRate > 0
      ? record.dailyRate
      : courier?.dailyRate || DEFAULT_SHIFT_RULES.dailyRate;

  return {
    ...record,
    clockInPhoto: stripPhotos ? "" : record.clockInPhoto,
    clockOutPhoto: stripPhotos ? null : record.clockOutPhoto,
    fotoVerifikasi: stripPhotos ? "" : record.fotoVerifikasi,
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
  return {
    ok: true,
    service: "KurirTracker Firebase RTDB",
    storageMode: getStorageMode(),
    rtdbNodes: [...RTDB_ROOT_NODES],
  };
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
  const serverDate = formatDateYmd();
  const stripPhotos = filters.includePhotos === "false";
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

  const [rawUsers, rawAttendance] = await Promise.all([
    canReadAny
      ? rtdbGet<Record<string, Record<string, unknown>>>("users")
      : Promise.resolve({
          [requester.id]: requester as unknown as Record<string, unknown>,
        }),
    attendancePromise,
  ]);

  const usersMap = normalizeUsersMap(rawUsers);
  let rows = flattenAttendanceRecords(rawAttendance, usersMap);

  // Scoping kepemilikan berdasarkan RBAC
  if (!canReadAny) {
    rows = rows.filter((r) => r.userId === requester.id);
  } else if (filters.courierId && filters.courierId !== "all") {
    rows = rows.filter((r) => r.userId === filters.courierId);
  }

  // Sort terbaru terlebih dahulu
  rows.sort(
    (a, b) => new Date(b.clockInAt).getTime() - new Date(a.clockInAt).getTime(),
  );

  // Tentukan shift aktif/terbaru hari ini (termasuk shift lintas tengah malam yang baru selesai Clock-Out hari ini)
  const rawCurrentShift = !canReadAny
    ? rows.find((r) => !r.clockOutAt) ||
      rows.find((r) => isShiftOnWibDate(r, serverDate)) ||
      null
    : null;

  // Simpan semua record yang berhak dibaca untuk kalkulasi ringkasan harian akurat
  // Untuk kurir, selalu sertakan shift aktif lintas hari agar Jam Masuk tidak pernah hilang
  const scopedBeforeActivity = rows.filter((r) => {
    if (!canReadAny && !r.clockOutAt) return true;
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
      );
    }
  }

  return {
    records: filteredRows.map((r) =>
      enrichAttendanceRecord(r, usersMap, stripPhotos),
    ),
    dailySummary,
    dailySummaryByUser,
    serverDate,
    currentShift: rawCurrentShift
      ? enrichAttendanceRecord(rawCurrentShift, usersMap, stripPhotos)
      : null,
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
  const [
    rawUserAttendance,
    rawDaySchedules,
    rawSettings,
    existingTodayShift,
  ] = await Promise.all([
    rtdbQueryByChildEqual<AttendanceRecord>("attendance", "userId", user.id),
    rtdbGet<Record<string, ShiftScheduleRecord>>(`shiftSchedules/${todayStr}`),
    rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${user.id}`),
    rtdbGet<ActiveShiftRecord>(`activeShifts/${todayStr}/${user.id}`),
  ]);

  const usersMap: Record<string, KurirUser> = { [user.id]: user };
  const allRecords = flattenAttendanceRecords(rawUserAttendance, usersMap);

  const openShift =
    (existingTodayShift?.status === "working" ? existingTodayShift : null) ||
    allRecords.find((r) => r.userId === user.id && !r.clockOutAt);
  if (openShift) {
    return {
      error: "Anda sudah Clock-In dan belum Clock-Out.",
      status: 409,
    };
  }

  // Cocokkan dengan jadwal shift aktif hari ini; jika tidak ada jadwal harian, hormati defaultStartTime & toleransi kurir
  const activeSchedule = Object.values(rawDaySchedules || {}).find(
    (sch) =>
      sch &&
      typeof sch === "object" &&
      sch.courierId === user.id &&
      sch.status !== "cancelled",
  );
  const isUnscheduled = !activeSchedule;
  const matchedScheduleId = activeSchedule?.shiftId ?? null;

  const effectiveStartTime =
    activeSchedule?.startTime ||
    rawSettings?.defaultStartTime ||
    DEFAULT_SHIFT_RULES.startTime;
  const effectiveTolerance =
    typeof activeSchedule?.toleranceMinutes === "number"
      ? activeSchedule.toleranceMinutes
      : typeof rawSettings?.lateToleranceMinutes === "number"
        ? rawSettings.lateToleranceMinutes
        : DEFAULT_SHIFT_RULES.lateToleranceMinutes;

  const nowIso = new Date().toISOString();
  const { slaStatus, lateMinutes } = computeSlaFromClockIn(nowIso, {
    startTime: effectiveStartTime,
    lateToleranceMinutes: effectiveTolerance,
  });
  const lat = Number(payload.lat.toFixed(6));
  const lng = Number(payload.lng.toFixed(6));
  const accuracy = payload.accuracy != null ? Math.round(payload.accuracy) : 10;
  const address =
    payload.addressLabel || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  const attendanceId = `att_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const shiftId = `shift_${todayStr}_${user.id}_${attendanceId.slice(-6)}`;
  const dailyRate =
    user.dailyRate > 0 ? user.dailyRate : DEFAULT_SHIFT_RULES.dailyRate;
  const hourlyRate =
    user.tarifPerJam > 0
      ? user.tarifPerJam
      : Math.round(dailyRate / DEFAULT_SHIFT_RULES.targetShiftHours);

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

  const initialRouteLegs: RouteLegSummary[] = [
    {
      type: "clock_in",
      sequence: 0,
      checkpointLogId: null,
      label: address,
      time: nowIso,
      lat,
      lng,
      distanceFromPrevMeters: 0,
      cumulativeDistanceMeters: 0,
      distanceMethod: "origin",
    },
  ];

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
    checkpointCount: 0,
    returnLegDistanceMeters: 0,
    returnLegMethod: null,
    totalDistanceMeters: 0,
    routeLegs: initialRouteLegs,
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

  return { record: enrichAttendanceRecord(record, usersMap) };
}

/**
 * Clock-Out atomik: menghitung segmen penutup (checkpoint terakhir -> titik Clock-Out),
 * memperbarui `attendance/{attendanceId}`, `activeShifts/{tanggal}/{userId}`,
 * `dailySummary/{tanggal}/{userId}`, dan `auditLog/{logId}` dalam satu `rtdbMultiUpdate`.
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
  const [rawUserAttendance, rawSettings, rawUserLogs] = await Promise.all([
    rtdbQueryByChildEqual<AttendanceRecord>("attendance", "userId", user.id),
    rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${user.id}`),
    rtdbQueryByChildEqual<Record<string, unknown>>(
      "checkpointLogs",
      "userId",
      user.id,
    ),
  ]);

  const usersMap: Record<string, KurirUser> = { [user.id]: user };
  const allRecords = flattenAttendanceRecords(rawUserAttendance, usersMap);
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

  // Kumpulkan seluruh checkpoint shift ini untuk menghitung segmen penutup ke titik Clock-Out
  const shiftCheckpoints = Object.entries(rawUserLogs || {})
    .filter(([, val]) => val && typeof val === "object")
    .map(([k, val]) => normalizeCheckpointLogRecord(val, k))
    .filter((cp) => checkpointBelongsToShift(cp, openShift))
    .sort((a, b) => {
      const seqDiff = (a.sequence ?? 0) - (b.sequence ?? 0);
      if (seqDiff !== 0) return seqDiff;
      return a.waktu.localeCompare(b.waktu);
    });

  const lastCp = shiftCheckpoints[shiftCheckpoints.length - 1] ?? null;
  const prevLat = lastCp ? lastCp.lat : openShift.clockInLat;
  const prevLng = lastCp ? lastCp.lng : openShift.clockInLng;
  const prevCumulative = lastCp
    ? (lastCp.cumulativeDistanceMeters ?? openShift.totalDistanceMeters ?? 0)
    : 0;

  const returnLeg = await calculateSegmentDistance(
    { lat: prevLat, lng: prevLng },
    { lat, lng },
  );
  const totalDistanceMeters = prevCumulative + returnLeg.distanceMeters;

  const baseLegs: RouteLegSummary[] =
    openShift.routeLegs && openShift.routeLegs.length > 0
      ? openShift.routeLegs.filter((l) => l.type !== "clock_out")
      : [
          {
            type: "clock_in",
            sequence: 0,
            checkpointLogId: null,
            label: openShift.clockInAddress || "Titik Clock-In",
            time: openShift.clockInAt,
            lat: openShift.clockInLat,
            lng: openShift.clockInLng,
            distanceFromPrevMeters: 0,
            cumulativeDistanceMeters: 0,
            distanceMethod: "origin",
          },
          ...shiftCheckpoints.map((cp, idx) => ({
            type: "checkpoint" as const,
            sequence: cp.sequence ?? idx + 1,
            checkpointLogId: cp.id,
            label: cp.locationLabel,
            time: cp.waktu,
            lat: cp.lat,
            lng: cp.lng,
            distanceFromPrevMeters: cp.distanceFromPrevMeters ?? 0,
            cumulativeDistanceMeters: cp.cumulativeDistanceMeters ?? 0,
            distanceMethod: (cp.distanceMethod ?? "haversine") as "road" | "haversine",
          })),
        ];

  const finalLegs: RouteLegSummary[] = [
    ...baseLegs,
    {
      type: "clock_out",
      sequence: shiftCheckpoints.length + 1,
      checkpointLogId: null,
      label: address,
      time: nowIso,
      lat,
      lng,
      distanceFromPrevMeters: returnLeg.distanceMeters,
      cumulativeDistanceMeters: totalDistanceMeters,
      distanceMethod: returnLeg.method,
    },
  ];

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
    checkpointCount: shiftCheckpoints.length,
    returnLegDistanceMeters: returnLeg.distanceMeters,
    returnLegMethod: returnLeg.method,
    totalDistanceMeters,
    routeLegs: finalLegs,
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
  );

  const auditEntry = createAuditLogEntry(
    user.id,
    "clock_out",
    {
      attendanceId: updatedRecord.id,
      shiftId: updatedRecord.shiftId,
      date: updatedRecord.date,
      totalMenit,
      checkpointCount: shiftCheckpoints.length,
      returnLegDistanceMeters: returnLeg.distanceMeters,
      totalDistanceMeters,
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

  return { record: enrichAttendanceRecord(updatedRecord, usersMap) };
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

function summarizeRouteLegsText(r: EnrichedAttendanceRecord): string {
  const legs = r.routeLegs || [];
  if (legs.length === 0) {
    return r.clockOutAddress
      ? `${r.clockInAddress} -> ${r.clockOutAddress}`
      : r.clockInAddress || "-";
  }
  return legs
    .map((leg) => {
      if (leg.type === "clock_in") return `IN: ${leg.label}`;
      if (leg.type === "clock_out") {
        return `OUT: ${leg.label} (+${formatDistanceKm(leg.distanceFromPrevMeters)} km)`;
      }
      return `CP${leg.sequence}: ${leg.label} (+${formatDistanceKm(leg.distanceFromPrevMeters)} km)`;
    })
    .join(" -> ");
}

export function buildAttendanceCsv(
  records: EnrichedAttendanceRecord[],
  meta: { clientName?: string; invoiceNumber?: string } = {},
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
    "Jumlah Checkpoint",
    "Total Jarak (km)",
    "Ringkasan Rute",
    "SLA Status",
    "Telat (Menit)",
    "Status",
    "Subtotal Invoicing (IDR)",
    "Nama Klien",
    "Nomor Invoice",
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
        r.checkpointCount ?? 0,
        formatDistanceKm(r.totalDistanceMeters ?? 0),
        summarizeRouteLegsText(r),
        r.slaStatus === "on_time" ? "Tepat Waktu" : "Terlambat",
        r.lateMinutes,
        r.status,
        r.dailyFee,
        meta.clientName || "",
        meta.invoiceNumber || "",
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
  meta: { clientName?: string; invoiceNumber?: string } = {},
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

  const { records } = await listAttendanceRecords(owner, {
    ...filters,
    includePhotos: "false",
  });
  const csv = buildAttendanceCsv(records, meta);
  const safeStart = filters.startDate || "all";
  const safeEnd = filters.endDate || "all";
  const filename = `kurirtracker-invoice-${safeStart}-to-${safeEnd}.csv`;

  await writeAuditLog(owner.id, "export_csv", {
    rowCount: records.length,
    filters,
    meta,
    filename,
  });

  return { csv, filename, rowCount: records.length };
}

export async function listInvoicesForOwner(
  owner: SafeKurirUser,
): Promise<{ invoices: InvoiceRecord[] } | { error: string; status: number }> {
  if (!hasPermission(owner.role, "reports", "export-csv")) {
    return { error: "Akses ditolak.", status: 403 };
  }
  await ensureRtdbSeeded();
  const raw =
    (await rtdbGet<Record<string, InvoiceRecord>>("invoices")) || {};
  const invoices = Object.values(raw)
    .filter((inv) => inv && typeof inv === "object")
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  return { invoices };
}

export async function createInvoiceForOwner(
  owner: SafeKurirUser,
  input: CreateInvoiceInput,
): Promise<{ invoice: InvoiceRecord } | { error: string; status: number }> {
  if (!hasPermission(owner.role, "reports", "export-csv")) {
    return { error: "Akses ditolak.", status: 403 };
  }
  await ensureRtdbSeeded();

  const { records } = await listAttendanceRecords(owner, {
    courierId: input.courierId === "all" ? undefined : input.courierId,
    startDate: input.startDate,
    endDate: input.endDate,
    includePhotos: "false",
  });

  const nowIso = new Date().toISOString();
  const id = `inv_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const totalShifts = records.length;
  const totalCheckpoints = records.reduce(
    (sum, r) => sum + (r.checkpointCount ?? 0),
    0,
  );
  const totalDistanceMeters = records.reduce(
    (sum, r) => sum + (r.totalDistanceMeters ?? 0),
    0,
  );
  const totalHours = Number(
    records.reduce((sum, r) => sum + (r.durationHours ?? 0), 0).toFixed(2),
  );
  const totalAmount = records.reduce((sum, r) => sum + r.dailyFee, 0);

  const invoice: InvoiceRecord = {
    id,
    invoiceNumber: input.invoiceNumber.trim(),
    clientName: input.clientName.trim(),
    clientAddress: input.clientAddress?.trim() || null,
    startDate: input.startDate,
    endDate: input.endDate,
    courierId: input.courierId || "all",
    courierName:
      input.courierId !== "all"
        ? records[0]?.courierName || null
        : "Semua Kurir",
    totalShifts,
    totalCheckpoints,
    totalDistanceMeters,
    totalHours,
    totalAmount,
    notes: input.notes?.trim() || null,
    createdBy: owner.id,
    createdAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    owner.id,
    "invoice_create",
    {
      invoiceId: id,
      invoiceNumber: invoice.invoiceNumber,
      clientName: invoice.clientName,
      totalShifts,
      totalDistanceMeters,
      totalAmount,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`invoices/${id}`]: invoice,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { invoice };
}
