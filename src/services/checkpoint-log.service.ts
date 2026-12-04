import "server-only";
import crypto from "node:crypto";
import {
  buildDailyUserSummary,
  ensureRtdbSeeded,
  flattenAttendanceRecords,
  formatDateYmd,
  normalizeCheckpointLogRecord,
  rtdbGet,
  rtdbMultiUpdate,
  rtdbQueryByChildEqual,
} from "@/lib/firebase-rtdb";
import {
  checkpointBelongsToShift,
  isActiveOpenShiftOnWibDate,
} from "@/lib/geo-distance";
import { verifyCheckpointAreaLocation } from "@/lib/location-verification";
import { hasPermission } from "@/lib/permissions";
import {
  appendCheckpointToRoute,
  rebuildRouteAfterCheckpointChange,
} from "@/lib/route-chain";
import { createAuditLogEntry } from "@/services/auth.service";
import { enrichAttendanceRecord } from "@/services/kurir.service";
import {
  ALL_AREA_CHECKPOINT_PROFILE_ID,
  DEFAULT_ALL_AREA_CHECKPOINT_PROFILE,
  type CheckpointAreaProfileRecord,
  type CourierWorkSettings,
} from "@/types/courier-settings";
import type {
  ActiveShiftRecord,
  AttendanceRecord,
  CheckpointLogRecord,
  EnrichedAttendanceRecord,
  KurirUser,
  SafeKurirUser,
} from "@/types/kurir";
import {
  checkpointIdParamSchema,
  type CheckpointScanInput,
} from "@/validators/kurir";

export async function createCheckpointScan(
  actor: SafeKurirUser,
  input: CheckpointScanInput,
  options: { now?: Date } = {},
): Promise<
  { record: CheckpointLogRecord } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "checkpoints", "scan")) {
    return {
      error: "Hanya kurir yang dapat melakukan scan checkpoint.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();

  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const todayStr = formatDateYmd(now);

  // Wajib sudah Clock-In pada tanggal WIB aktif (tidak mengaitkan ke shift hari sebelumnya yang lupa Clock-Out)
  const [rawUserAttendance, rawUserLogs, rawSettings] = await Promise.all([
    rtdbQueryByChildEqual<AttendanceRecord>("attendance", "userId", actor.id),
    rtdbQueryByChildEqual<Record<string, unknown>>(
      "checkpointLogs",
      "userId",
      actor.id,
    ),
    rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${actor.id}`),
  ]);

  const usersMap: Record<string, KurirUser> = { [actor.id]: actor };
  const allAttendance = flattenAttendanceRecords(
    rawUserAttendance,
    usersMap,
  ).sort(
    (a, b) => new Date(b.clockInAt).getTime() - new Date(a.clockInAt).getTime(),
  );

  const openShift = allAttendance.find(
    (r) => r.userId === actor.id && isActiveOpenShiftOnWibDate(r, todayStr),
  );
  if (!openShift) {
    return {
      error:
        "Anda harus melakukan Clock-In terlebih dahulu sebelum merekam Checkpoint.",
      status: 409,
    };
  }

  const id = `chk-${now.getTime()}-${crypto.randomBytes(3).toString("hex")}`;
  const lat = Number(input.lat.toFixed(6));
  const lng = Number(input.lng.toFixed(6));
  const accuracy =
    typeof input.accuracy === "number" && Number.isFinite(input.accuracy)
      ? Math.max(0, Math.round(input.accuracy))
      : 0;

  const locationLabel = input.locationLabel?.trim();
  if (!locationLabel) {
    return { error: "Lokasi Checkpoint wajib diisi.", status: 422 };
  }

  // Validasi radius terhadap Profil Area Checkpoint yang di-assign ke kurir
  const assignedAreaIds = Array.isArray(rawSettings?.checkpointAreaProfileIds)
    ? rawSettings.checkpointAreaProfileIds
    : [];
  if (assignedAreaIds.length > 0) {
    const rawAreaProfiles = await rtdbGet<
      Record<string, CheckpointAreaProfileRecord>
    >("checkpointAreaProfiles");
    const assignedProfiles = assignedAreaIds
      .map((profileId) =>
        profileId === ALL_AREA_CHECKPOINT_PROFILE_ID
          ? rawAreaProfiles?.[profileId] || DEFAULT_ALL_AREA_CHECKPOINT_PROFILE
          : rawAreaProfiles?.[profileId],
      )
      .filter((p): p is CheckpointAreaProfileRecord => Boolean(p && p.id));
    const areaCheck = verifyCheckpointAreaLocation({
      lat,
      lng,
      accuracy,
      areaProfiles: assignedProfiles,
    });
    if (!areaCheck.allowed) {
      return { error: areaCheck.reason, status: 422 };
    }
  }

  // Ambil checkpoint sebelumnya dalam shift aktif ini
  const shiftCheckpoints = Object.entries(rawUserLogs || {})
    .filter(([, val]) => val && typeof val === "object")
    .map(([k, val]) => normalizeCheckpointLogRecord(val, k))
    .filter((cp) => checkpointBelongsToShift(cp, openShift));

  const {
    record,
    routeLegs: nextLegs,
    checkpointCount: sequence,
    totalDistanceMeters: cumulativeDistanceMeters,
    updatedAttendance,
  } = await appendCheckpointToRoute({
    openShift,
    existingCheckpoints: shiftCheckpoints,
    checkpoint: {
      id,
      userId: actor.id,
      courierName: actor.name,
      employeeId: actor.employeeId,
      lat,
      lng,
      accuracy,
      locationLabel,
      note: input.note?.trim() || null,
      photoDataUrl: input.photoDataUrl,
      nowIso,
      date: openShift.date || todayStr,
    },
  });

  const userSameDayRecords = allAttendance
    .filter((r) => r.userId === actor.id && r.date === openShift.date)
    .map((r) => (r.id === openShift.id ? updatedAttendance : r));

  const userDailySummary = buildDailyUserSummary(
    openShift.date,
    actor.id,
    userSameDayRecords,
  );

  const auditEntry = createAuditLogEntry(
    actor.id,
    "checkpoint_scan",
    {
      checkpointLogId: id,
      attendanceId: openShift.id,
      shiftId: openShift.shiftId,
      sequence,
      lat: record.lat,
      lng: record.lng,
      accuracy: record.accuracy,
      locationLabel: record.locationLabel,
      distanceFromPrevMeters: record.distanceFromPrevMeters,
      cumulativeDistanceMeters,
      distanceMethod: record.distanceMethod,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`checkpointLogs/${id}`]: record,
    [`attendance/${openShift.id}/checkpointCount`]: sequence,
    [`attendance/${openShift.id}/totalDistanceMeters`]:
      cumulativeDistanceMeters,
    [`attendance/${openShift.id}/routeLegs`]: nextLegs,
    [`activeShifts/${openShift.date}/${actor.id}/lastLat`]: lat,
    [`activeShifts/${openShift.date}/${actor.id}/lastLng`]: lng,
    [`activeShifts/${openShift.date}/${actor.id}/lastAddress`]: locationLabel,
    [`activeShifts/${openShift.date}/${actor.id}/updatedAt`]: nowIso,
    [`dailySummary/${openShift.date}/${actor.id}`]: userDailySummary,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { record };
}

export async function listCheckpointScans(
  actor: SafeKurirUser,
  filters: {
    courierId?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    attendanceId?: string;
  } = {},
): Promise<
  { records: CheckpointLogRecord[] } | { error: string; status: number }
> {
  const canReadAny = hasPermission(actor.role, "checkpoints", "read-any");
  const canReadOwn = hasPermission(actor.role, "checkpoints", "read-own");
  if (!canReadAny && !canReadOwn) {
    return { error: "Akses ditolak.", status: 403 };
  }

  await ensureRtdbSeeded();

  const normalizedCourierFilter =
    filters.courierId && filters.courierId !== "all"
      ? filters.courierId
      : undefined;
  const scopedUserId = canReadAny ? normalizedCourierFilter : actor.id;
  const raw = scopedUserId
    ? await rtdbQueryByChildEqual<Record<string, unknown>>(
        "checkpointLogs",
        "userId",
        scopedUserId,
      )
    : (await rtdbGet<Record<string, Record<string, unknown>>>(
        "checkpointLogs",
      )) || {};

  const records = Object.entries(raw)
    .filter(([, rec]) => rec && typeof rec === "object")
    .map(([k, rec]) => normalizeCheckpointLogRecord(rec, k))
    .filter((rec) => {
      if (scopedUserId && rec.userId !== scopedUserId) return false;
      if (filters.date && rec.date !== filters.date) return false;
      if (filters.startDate && rec.date < filters.startDate) return false;
      if (filters.endDate && rec.date > filters.endDate) return false;
      if (filters.attendanceId && rec.attendanceId !== filters.attendanceId) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.waktu.localeCompare(a.waktu));

  return { records };
}

async function resolveShiftForCheckpoint(
  rawUserAttendance: Record<string, unknown> | null,
  usersMap: Record<string, KurirUser>,
  actorId: string,
  target: CheckpointLogRecord,
): Promise<{
  shift: AttendanceRecord | null;
  attendancePath: string | null;
  flatRecords: AttendanceRecord[];
}> {
  let flatRecords = flattenAttendanceRecords(rawUserAttendance, usersMap);
  let shift =
    flatRecords.find((r) => checkpointBelongsToShift(target, r)) || null;
  let attendancePath: string | null = shift ? `attendance/${shift.id}` : null;

  const bucketDate = shift?.date || target.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bucketDate)) {
    return { shift, attendancePath, flatRecords };
  }

  const rawDateBucket = await rtdbGet<Record<string, unknown>>(
    `attendance/${bucketDate}`,
  );
  if (!rawDateBucket || typeof rawDateBucket !== "object") {
    return { shift, attendancePath, flatRecords };
  }

  const legacyRecords = flattenAttendanceRecords(
    { [bucketDate]: rawDateBucket },
    usersMap,
  ).filter((r) => r.userId === actorId);
  if (legacyRecords.length === 0) {
    return { shift, attendancePath, flatRecords };
  }

  const mergedById = new Map<string, AttendanceRecord>();
  for (const r of flatRecords) mergedById.set(r.id, r);
  for (const r of legacyRecords) {
    if (!mergedById.has(r.id)) mergedById.set(r.id, r);
  }
  flatRecords = Array.from(mergedById.values());

  if (!shift) {
    shift =
      legacyRecords.find((r) => checkpointBelongsToShift(target, r)) || null;
    if (shift) {
      attendancePath = `attendance/${shift.date}/${shift.id}`;
    }
  }

  return { shift, attendancePath, flatRecords };
}

async function applyRebuiltShiftUpdates(params: {
  shift: AttendanceRecord;
  attendancePath: string;
  flatRecords: AttendanceRecord[];
  rawUserLogs: Record<string, Record<string, unknown>> | null;
  deletedCheckpointId: string;
  actorId: string;
  todayStr: string;
  nowIso: string;
  updates: Record<string, unknown>;
}): Promise<AttendanceRecord> {
  const {
    shift,
    attendancePath,
    flatRecords,
    rawUserLogs,
    deletedCheckpointId,
    actorId,
    todayStr,
    nowIso,
    updates,
  } = params;

  const originalShiftLogs = Object.entries(rawUserLogs || {})
    .filter(([, val]) => val && typeof val === "object")
    .map(([k, val]) => normalizeCheckpointLogRecord(val, k))
    .filter((cp) => checkpointBelongsToShift(cp, shift));

  const { updatedShift, changedCheckpoints, lastRemaining } =
    await rebuildRouteAfterCheckpointChange({
      shift,
      originalCheckpoints: originalShiftLogs,
      deletedCheckpointId,
    });

  for (const updatedCp of changedCheckpoints) {
    updates[`checkpointLogs/${updatedCp.id}`] = updatedCp;
  }

  updates[`${attendancePath}/checkpointCount`] = updatedShift.checkpointCount;
  updates[`${attendancePath}/returnLegDistanceMeters`] =
    updatedShift.returnLegDistanceMeters;
  updates[`${attendancePath}/returnLegMethod`] = updatedShift.returnLegMethod;
  updates[`${attendancePath}/totalDistanceMeters`] =
    updatedShift.totalDistanceMeters;
  updates[`${attendancePath}/routeLegs`] = updatedShift.routeLegs;

  const userSameDayRecords = flatRecords
    .filter((r) => r.userId === actorId && r.date === shift.date)
    .map((r) => (r.id === shift.id ? updatedShift : r));
  updates[`dailySummary/${shift.date}/${actorId}`] = buildDailyUserSummary(
    shift.date,
    actorId,
    userSameDayRecords,
  );

  if (isActiveOpenShiftOnWibDate(shift, todayStr)) {
    const activeShift = await rtdbGet<ActiveShiftRecord>(
      `activeShifts/${shift.date}/${actorId}`,
    );
    if (
      activeShift &&
      activeShift.status === "working" &&
      activeShift.recordId === shift.id
    ) {
      updates[`activeShifts/${shift.date}/${actorId}/lastLat`] = lastRemaining
        ? lastRemaining.lat
        : shift.clockInLat;
      updates[`activeShifts/${shift.date}/${actorId}/lastLng`] = lastRemaining
        ? lastRemaining.lng
        : shift.clockInLng;
      updates[`activeShifts/${shift.date}/${actorId}/lastAddress`] =
        lastRemaining ? lastRemaining.locationLabel : shift.clockInAddress;
      updates[`activeShifts/${shift.date}/${actorId}/updatedAt`] = nowIso;
    }
  }

  return updatedShift;
}

export async function deleteCheckpointScan(
  actor: SafeKurirUser,
  rawCheckpointId: string,
  options: { now?: Date } = {},
): Promise<
  | {
      deletedCheckpointId: string;
      attendanceId: string | null;
      updatedShift: EnrichedAttendanceRecord | null;
    }
  | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "checkpoints", "delete-own")) {
    return {
      error: "Akses ditolak. Hanya kurir yang diizinkan menghapus checkpoint.",
      status: 403,
    };
  }

  const parsedId = checkpointIdParamSchema.safeParse(rawCheckpointId);
  if (!parsedId.success) {
    return {
      error: parsedId.error.issues[0]?.message || "ID checkpoint tidak valid.",
      status: 422,
    };
  }
  const checkpointId = parsedId.data;

  await ensureRtdbSeeded();

  const rawTarget = await rtdbGet<Record<string, unknown>>(
    `checkpointLogs/${checkpointId}`,
  );
  if (!rawTarget || typeof rawTarget !== "object") {
    return {
      error: "Checkpoint tidak ditemukan.",
      status: 404,
    };
  }

  const target = normalizeCheckpointLogRecord(rawTarget, checkpointId);
  if (target.userId !== actor.id) {
    return {
      error:
        "Akses ditolak. Anda hanya dapat menghapus checkpoint milik Anda sendiri.",
      status: 403,
    };
  }

  const [rawUserAttendance, rawUserLogs] = await Promise.all([
    rtdbQueryByChildEqual<AttendanceRecord>("attendance", "userId", actor.id),
    rtdbQueryByChildEqual<Record<string, unknown>>(
      "checkpointLogs",
      "userId",
      actor.id,
    ),
  ]);

  const usersMap: Record<string, KurirUser> = { [actor.id]: actor };
  const { shift, attendancePath, flatRecords } =
    await resolveShiftForCheckpoint(
      rawUserAttendance,
      usersMap,
      actor.id,
      target,
    );

  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const todayStr = formatDateYmd(now);

  const updates: Record<string, unknown> = {
    [`checkpointLogs/${checkpointId}`]: null,
  };

  let updatedShift: AttendanceRecord | null = null;
  if (shift && attendancePath) {
    updatedShift = await applyRebuiltShiftUpdates({
      shift,
      attendancePath,
      flatRecords,
      rawUserLogs,
      deletedCheckpointId: checkpointId,
      actorId: actor.id,
      todayStr,
      nowIso,
      updates,
    });
  }

  const auditEntry = createAuditLogEntry(
    actor.id,
    "checkpoint_delete",
    {
      checkpointLogId: checkpointId,
      attendanceId: shift?.id ?? target.attendanceId ?? null,
      shiftId: shift?.shiftId ?? target.shiftId ?? null,
      date: shift?.date ?? target.date,
      locationLabel: target.locationLabel,
      remainingCheckpoints: updatedShift?.checkpointCount ?? 0,
      totalDistanceMeters: updatedShift?.totalDistanceMeters ?? 0,
    },
    nowIso,
  );
  updates[`auditLog/${auditEntry.id}`] = auditEntry;

  await rtdbMultiUpdate(updates);

  const includeInvoicing = hasPermission(actor.role, "reports", "export-csv");

  return {
    deletedCheckpointId: checkpointId,
    attendanceId: shift?.id ?? target.attendanceId ?? null,
    updatedShift: updatedShift
      ? enrichAttendanceRecord(
          updatedShift,
          usersMap,
          false,
          todayStr,
          includeInvoicing,
        )
      : null,
  };
}
