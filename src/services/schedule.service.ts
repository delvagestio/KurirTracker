import "server-only";
import crypto from "node:crypto";
import {
  DEFAULT_SHIFT_RULES,
  ensureRtdbSeeded,
  formatDateYmd,
  normalizeUser,
  rtdbGet,
  rtdbMultiUpdate,
} from "@/lib/firebase-rtdb";
import {
  addDaysYmd,
  buildScheduleDays,
  getMondayOfWeekYmd,
  resolveScheduleWindow,
} from "@/lib/schedule-helpers";
import { resolveAllAreaMode } from "@/lib/domain/user-domain";
import { hasPermission } from "@/lib/permissions";
import { createAuditLogEntry } from "@/services/auth.service";
import {
  ALL_AREA_CHECKPOINT_PROFILE_ID,
  ALL_AREA_WORK_LOCATION_PROFILE_ID,
  DEFAULT_ALL_AREA_CHECKPOINT_PROFILE,
  type CheckpointAreaProfileRecord,
  type CourierWorkSettings,
  type WorkLocationProfileRecord,
} from "@/types/courier-settings";
import type {
  KurirUser,
  LeaveRequestRecord,
  SafeKurirUser,
  ShiftScheduleRecord,
} from "@/types/kurir";
import type {
  ShiftProfileRecord,
  WeeklyLeaveOverlay,
  WeeklyShiftItem,
} from "@/types/schedule";
import type {
  ScheduleQueryInput,
  ShiftScheduleCreateInput,
  ShiftScheduleUpdateInput,
} from "@/validators/kurir";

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

/**
 * Memeriksa bentrok jadwal aktif untuk kurir yang sama pada tanggal yang sama.
 */
export function findOverlappingScheduleRecord(
  daySchedules: Record<string, ShiftScheduleRecord> | null | undefined,
  candidate: {
    courierId: string;
    startTime: string;
    endTime: string;
    excludeShiftId?: string;
  },
): ShiftScheduleRecord | null {
  if (!daySchedules || typeof daySchedules !== "object") return null;

  for (const [key, item] of Object.entries(daySchedules)) {
    if (!item || typeof item !== "object") continue;
    if (item.status === "cancelled") continue;
    const shiftId = item.shiftId || key;
    if (candidate.excludeShiftId && shiftId === candidate.excludeShiftId) {
      continue;
    }
    if (item.courierId !== candidate.courierId) continue;
    if (
      candidate.startTime < item.endTime &&
      item.startTime < candidate.endTime
    ) {
      return { ...item, shiftId };
    }
  }
  return null;
}

function toWeeklyShiftItem(
  rec: ShiftScheduleRecord,
  usersMap: Record<string, KurirUser>,
  defaultTolerance: number,
): WeeklyShiftItem {
  const courier = usersMap[rec.courierId];
  return {
    shiftId: rec.shiftId,
    courierId: rec.courierId,
    courierName: courier?.name || "Kurir",
    employeeId: courier?.employeeId || "-",
    area: courier?.area || "-",
    date: rec.date,
    startTime: rec.startTime,
    endTime: rec.endTime,
    toleranceMinutes:
      typeof rec.toleranceMinutes === "number"
        ? rec.toleranceMinutes
        : defaultTolerance,
    status: rec.status,
    note: rec.note ?? null,
    updatedAt: rec.updatedAt,
    cancelledAt: rec.cancelledAt ?? undefined,
    isModified: rec.updatedAt !== rec.createdAt && rec.status === "active",
  };
}

/**
 * Mengambil daftar jadwal mingguan (atau rentang tanggal) beserta izin disetujui yang relevan.
 */
export async function listSchedules(
  actor: SafeKurirUser,
  query: ScheduleQueryInput = {},
): Promise<
  | {
      weekStart: string;
      startDate: string;
      endDate: string;
      shifts: WeeklyShiftItem[];
      leaves: WeeklyLeaveOverlay[];
    }
  | { error: string; status: number }
> {
  const canReadAny = hasPermission(actor.role, "schedules", "read-any");
  const canReadOwn = hasPermission(actor.role, "schedules", "read-own");
  if (!canReadAny && !canReadOwn) {
    return { error: "Akses ditolak.", status: 403 };
  }

  await ensureRtdbSeeded();

  const todayStr = formatDateYmd();
  const weekStart = query.weekStart
    ? getMondayOfWeekYmd(query.weekStart)
    : query.startDate
      ? getMondayOfWeekYmd(query.startDate)
      : getMondayOfWeekYmd(todayStr);
  const startDate = query.startDate || weekStart;
  const endDate = query.endDate || addDaysYmd(weekStart, 6);
  const includeCancelled = query.includeCancelled === "true" && canReadAny;
  const scopedCourierId = canReadAny ? query.courierId : actor.id;

  const [rawUsers, rawAllSchedules, rawLeaveRequests] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, Record<string, ShiftScheduleRecord>>>(
      "shiftSchedules",
    ),
    rtdbGet<Record<string, Record<string, LeaveRequestRecord>>>(
      "leaveRequests",
    ),
  ]);

  const usersMap = normalizeUsersMap(rawUsers);
  const defaultTolerance = DEFAULT_SHIFT_RULES.lateToleranceMinutes;

  const shifts: WeeklyShiftItem[] = [];
  for (const [dateKey, dayMap] of Object.entries(rawAllSchedules || {})) {
    if (dateKey < startDate || dateKey > endDate) continue;
    if (!dayMap || typeof dayMap !== "object") continue;
    for (const [shiftId, rec] of Object.entries(dayMap)) {
      if (!rec || typeof rec !== "object") continue;
      if (!includeCancelled && rec.status === "cancelled") continue;
      if (scopedCourierId && rec.courierId !== scopedCourierId) continue;
      shifts.push(
        toWeeklyShiftItem(
          {
            ...rec,
            shiftId: rec.shiftId || shiftId,
            date: rec.date || dateKey,
          },
          usersMap,
          defaultTolerance,
        ),
      );
    }
  }

  shifts.sort((a, b) => {
    const dateDiff = a.date.localeCompare(b.date);
    if (dateDiff !== 0) return dateDiff;
    return a.startTime.localeCompare(b.startTime);
  });

  const leaves: WeeklyLeaveOverlay[] = [];
  for (const [cid, reqs] of Object.entries(rawLeaveRequests || {})) {
    if (scopedCourierId && cid !== scopedCourierId) continue;
    if (!reqs || typeof reqs !== "object") continue;
    for (const [reqId, req] of Object.entries(reqs)) {
      if (!req || typeof req !== "object") continue;
      if (req.status !== "approved") continue;
      if (req.startDate <= endDate && startDate <= req.endDate) {
        const courier = usersMap[req.courierId || cid];
        leaves.push({
          id: req.id || reqId,
          courierId: req.courierId || cid,
          courierName: courier?.name || "Kurir",
          startDate: req.startDate,
          endDate: req.endDate,
          type: req.type,
          status: "approved",
          reason: req.reason,
          reviewNote: req.reviewNote ?? null,
        });
      }
    }
  }

  return {
    weekStart,
    startDate,
    endDate,
    shifts,
    leaves,
  };
}

/**
 * Membuat jadwal shift baru (khusus Owner) dengan pencegahan bentrok & auditLog atomik.
 */
export async function createShiftSchedule(
  actor: SafeKurirUser,
  input: ShiftScheduleCreateInput,
): Promise<
  | { shift: WeeklyShiftItem }
  | { error: string; status: number; conflict?: ShiftScheduleRecord }
> {
  if (!hasPermission(actor.role, "schedules", "create")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat membuat jadwal shift.",
      status: 403,
    };
  }

  if (input.startTime >= input.endTime) {
    return {
      error:
        "Shift melewati tengah malam tidak didukung. Jam selesai harus lebih besar dari jam mulai.",
      status: 422,
    };
  }

  await ensureRtdbSeeded();

  const [rawUsers, rawDaySchedules] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, ShiftScheduleRecord>>(
      `shiftSchedules/${input.date}`,
    ),
  ]);

  const usersMap = normalizeUsersMap(rawUsers);
  const courier = usersMap[input.courierId];
  if (!courier || courier.role !== "kurir") {
    return { error: "Kurir tidak ditemukan.", status: 404 };
  }
  if (!courier.statusAktif) {
    return {
      error: "Akun kurir sudah dinonaktifkan dan tidak dapat dijadwalkan.",
      status: 422,
    };
  }

  const conflict = findOverlappingScheduleRecord(rawDaySchedules, {
    courierId: input.courierId,
    startTime: input.startTime,
    endTime: input.endTime,
  });
  if (conflict) {
    return {
      error: `Jadwal bentrok dengan shift ${conflict.startTime} – ${conflict.endTime} WIB milik ${courier.name} pada ${input.date}.`,
      status: 409,
      conflict,
    };
  }

  const defaultTolerance = DEFAULT_SHIFT_RULES.lateToleranceMinutes;
  const nowIso = new Date().toISOString();
  const shiftId = `sch_${input.date.replace(/-/g, "")}_${crypto.randomBytes(4).toString("hex")}`;

  const record: ShiftScheduleRecord = {
    shiftId,
    courierId: input.courierId,
    date: input.date,
    startTime: input.startTime,
    endTime: input.endTime,
    toleranceMinutes:
      typeof input.toleranceMinutes === "number"
        ? input.toleranceMinutes
        : defaultTolerance,
    status: "active",
    note: input.note?.trim() || null,
    createdBy: actor.id,
    updatedBy: actor.id,
    cancelledAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "schedule_create",
    {
      shiftId,
      courierId: record.courierId,
      date: record.date,
      startTime: record.startTime,
      endTime: record.endTime,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`shiftSchedules/${record.date}/${shiftId}`]: record,
    [`scheduleIndex/${record.courierId}/${record.date}`]: shiftId,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return {
    shift: toWeeklyShiftItem(record, usersMap, defaultTolerance),
  };
}

async function locateShiftById(
  shiftId: string,
): Promise<{ date: string; record: ShiftScheduleRecord } | null> {
  const allSchedules =
    await rtdbGet<Record<string, Record<string, ShiftScheduleRecord>>>(
      "shiftSchedules",
    );
  for (const [dateKey, dayMap] of Object.entries(allSchedules || {})) {
    if (!dayMap || typeof dayMap !== "object") continue;
    const found = dayMap[shiftId];
    if (found && typeof found === "object") {
      return {
        date: found.date || dateKey,
        record: {
          ...found,
          shiftId: found.shiftId || shiftId,
          date: found.date || dateKey,
        },
      };
    }
  }
  return null;
}

/**
 * Mengubah jadwal shift (khusus Owner) dengan pemeriksaan bentrok ulang.
 */
export async function updateShiftSchedule(
  actor: SafeKurirUser,
  shiftId: string,
  patch: ShiftScheduleUpdateInput,
): Promise<
  | { shift: WeeklyShiftItem }
  | { error: string; status: number; conflict?: ShiftScheduleRecord }
> {
  if (!hasPermission(actor.role, "schedules", "update")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat mengubah jadwal shift.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();

  const located = await locateShiftById(shiftId);
  if (!located) {
    return { error: "Jadwal shift tidak ditemukan.", status: 404 };
  }
  if (located.record.status === "cancelled") {
    return {
      error: "Jadwal yang sudah dibatalkan tidak dapat diubah.",
      status: 409,
    };
  }

  const nextDate = patch.date ?? located.record.date;
  const nextStart = patch.startTime ?? located.record.startTime;
  const nextEnd = patch.endTime ?? located.record.endTime;

  if (nextStart >= nextEnd) {
    return {
      error:
        "Shift melewati tengah malam tidak didukung. Jam selesai harus lebih besar dari jam mulai.",
      status: 422,
    };
  }

  const [rawUsers, targetDaySchedules] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, ShiftScheduleRecord>>(`shiftSchedules/${nextDate}`),
  ]);

  const conflict = findOverlappingScheduleRecord(targetDaySchedules, {
    courierId: located.record.courierId,
    startTime: nextStart,
    endTime: nextEnd,
    excludeShiftId: shiftId,
  });
  if (conflict) {
    return {
      error: `Jadwal bentrok dengan shift ${conflict.startTime} – ${conflict.endTime} WIB pada ${nextDate}.`,
      status: 409,
      conflict,
    };
  }

  const usersMap = normalizeUsersMap(rawUsers);
  const defaultTolerance = DEFAULT_SHIFT_RULES.lateToleranceMinutes;
  const nowIso = new Date().toISOString();

  const updated: ShiftScheduleRecord = {
    ...located.record,
    date: nextDate,
    startTime: nextStart,
    endTime: nextEnd,
    toleranceMinutes:
      patch.toleranceMinutes !== undefined
        ? patch.toleranceMinutes
        : located.record.toleranceMinutes,
    note:
      patch.note !== undefined
        ? patch.note?.trim() || null
        : located.record.note,
    updatedBy: actor.id,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "schedule_update",
    {
      shiftId,
      courierId: updated.courierId,
      fromDate: located.date,
      toDate: nextDate,
      startTime: nextStart,
      endTime: nextEnd,
    },
    nowIso,
  );

  const updates: Record<string, unknown> = {
    [`shiftSchedules/${nextDate}/${shiftId}`]: updated,
    [`scheduleIndex/${updated.courierId}/${nextDate}`]: shiftId,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  };

  if (located.date !== nextDate) {
    updates[`shiftSchedules/${located.date}/${shiftId}`] = null;
    updates[`scheduleIndex/${updated.courierId}/${located.date}`] = null;
  }

  await rtdbMultiUpdate(updates);

  return {
    shift: toWeeklyShiftItem(updated, usersMap, defaultTolerance),
  };
}

/**
 * Membatalkan jadwal shift (khusus Owner) sambil menyimpan riwayat pembatalan & auditLog.
 */
export async function cancelShiftSchedule(
  actor: SafeKurirUser,
  shiftId: string,
): Promise<{ shift: WeeklyShiftItem } | { error: string; status: number }> {
  if (!hasPermission(actor.role, "schedules", "cancel")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat membatalkan jadwal shift.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();

  const located = await locateShiftById(shiftId);
  if (!located) {
    return { error: "Jadwal shift tidak ditemukan.", status: 404 };
  }

  const rawUsers =
    await rtdbGet<Record<string, Record<string, unknown>>>("users");
  const usersMap = normalizeUsersMap(rawUsers);
  const defaultTolerance = DEFAULT_SHIFT_RULES.lateToleranceMinutes;
  const nowIso = new Date().toISOString();

  const cancelled: ShiftScheduleRecord = {
    ...located.record,
    status: "cancelled",
    cancelledAt: nowIso,
    updatedBy: actor.id,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "schedule_cancel",
    {
      shiftId,
      courierId: cancelled.courierId,
      date: cancelled.date,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`shiftSchedules/${cancelled.date}/${shiftId}`]: cancelled,
    [`scheduleIndex/${cancelled.courierId}/${cancelled.date}`]: null,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return {
    shift: toWeeklyShiftItem(cancelled, usersMap, defaultTolerance),
  };
}

/**
 * Mengambil jadwal hari ini + 7 hari ke depan untuk kurir yang sedang masuk.
 */
export async function getMyScheduleOverview(
  actor: SafeKurirUser,
  options:
    | number
    | {
        daysAhead?: number;
        month?: string;
        startDate?: string;
        endDate?: string;
      } = {},
) {
  const todayStr = formatDateYmd();
  const windowParams =
    typeof options === "number"
      ? { daysAhead: options }
      : {
          daysAhead: options.daysAhead,
          month: options.month,
          startDate: options.startDate,
          endDate: options.endDate,
        };
  const {
    startDate: rangeStart,
    endDate: rangeEnd,
    mode,
  } = resolveScheduleWindow({
    todayYmd: todayStr,
    ...windowParams,
  });

  const [res, rawSettings] = await Promise.all([
    listSchedules(actor, {
      startDate: rangeStart,
      endDate: rangeEnd,
      courierId: actor.id,
      includeCancelled: "false",
    }),
    rtdbGet<CourierWorkSettings | null>(`courierSettings/${actor.id}`),
  ]);
  if ("error" in res) return res;

  const area = actor.area || "Area Operasional";
  const defaultShift = {
    label: rawSettings?.shiftProfileName || `Shift ${area}`,
    startTime: rawSettings?.defaultStartTime || DEFAULT_SHIFT_RULES.startTime,
    endTime: rawSettings?.defaultEndTime || DEFAULT_SHIFT_RULES.endTime,
    area,
  };

  const {
    days,
    today: todayItem,
    upcoming,
  } = buildScheduleDays({
    startDate: rangeStart,
    endDate: rangeEnd,
    todayYmd: todayStr,
    shifts: res.shifts,
    leaves: res.leaves,
    defaultToleranceMinutes:
      rawSettings?.lateToleranceMinutes ??
      DEFAULT_SHIFT_RULES.lateToleranceMinutes,
    fallbackArea: area,
  });

  const workLocation = rawSettings?.workLocation ?? null;
  const workLocationProfileId =
    rawSettings?.workLocationProfileId ??
    (workLocation ? null : ALL_AREA_WORK_LOCATION_PROFILE_ID);
  const workLocationProfileName =
    rawSettings?.workLocationProfileName ?? (workLocation ? null : "All Area");

  const [workLocationIsAllArea, shiftProfile, rawCheckpointAreaProfiles] =
    await Promise.all([
      resolveAllAreaMode({ workLocation, workLocationProfileId }, (profileId) =>
        rtdbGet<WorkLocationProfileRecord | null>(
          `workLocationProfiles/${profileId}`,
        ),
      ),
      rawSettings?.shiftProfileId
        ? rtdbGet<ShiftProfileRecord | null>(
            `shiftProfiles/${rawSettings.shiftProfileId}`,
          )
        : Promise.resolve(null),
      rawSettings?.checkpointAreaProfileIds &&
      rawSettings.checkpointAreaProfileIds.length > 0
        ? rtdbGet<Record<string, CheckpointAreaProfileRecord>>(
            "checkpointAreaProfiles",
          )
        : Promise.resolve(null),
    ]);

  const checkpointAreaIds = rawSettings?.checkpointAreaProfileIds ?? [];
  const checkpointAreaProfiles: CheckpointAreaProfileRecord[] =
    checkpointAreaIds
      .map((id) =>
        id === ALL_AREA_CHECKPOINT_PROFILE_ID
          ? rawCheckpointAreaProfiles?.[id] ||
            DEFAULT_ALL_AREA_CHECKPOINT_PROFILE
          : rawCheckpointAreaProfiles?.[id],
      )
      .filter((p): p is CheckpointAreaProfileRecord => Boolean(p && p.id));

  return {
    today: todayItem,
    upcoming,
    days,
    startDate: rangeStart,
    endDate: rangeEnd,
    mode,
    defaultShift,
    workLocationProfileId,
    workLocationProfileName,
    workLocationIsAllArea,
    workLocation,
    checkpoints: rawSettings?.checkpoints ?? [],
    shiftLocations: shiftProfile?.locations ?? [],
    checkpointAreaProfiles,
  };
}

/**
 * Mengambil daftar kurir aktif untuk dropdown penyusunan jadwal shift (khusus Owner).
 */
export async function listActiveCouriersForScheduling(
  actor: SafeKurirUser,
): Promise<
  | {
      couriers: Array<{
        id: string;
        name: string;
        employeeId: string;
        area: string;
        avatarUrl: string;
        defaultStartTime: string;
        defaultEndTime: string;
        lateToleranceMinutes: number;
      }>;
    }
  | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "schedules", "read-any")) {
    return {
      error:
        "Akses ditolak. Hanya Owner yang dapat melihat daftar kurir aktif.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const rawUsers =
    await rtdbGet<Record<string, Record<string, unknown>>>("users");

  const usersMap = normalizeUsersMap(rawUsers);
  const defaultStartTime = DEFAULT_SHIFT_RULES.startTime;
  const defaultEndTime = DEFAULT_SHIFT_RULES.endTime;
  const defaultTolerance = DEFAULT_SHIFT_RULES.lateToleranceMinutes;

  const couriers = Object.values(usersMap)
    .filter((u) => u.role === "kurir" && u.statusAktif)
    .sort((a, b) => a.name.localeCompare(b.name, "id"))
    .map((u) => ({
      id: u.id,
      name: u.name,
      employeeId: u.employeeId,
      area: u.area || "-",
      avatarUrl: u.avatarUrl || "/logo-icon.png",
      defaultStartTime,
      defaultEndTime,
      lateToleranceMinutes: defaultTolerance,
    }));

  return { couriers };
}

/**
 * Membangun ulang `scheduleIndex/{courierId}/{YYYY-MM-DD}` secara idempoten dari `shiftSchedules`.
 */
export async function rebuildScheduleIndexFromSchedules(): Promise<{
  indexedCount: number;
}> {
  await ensureRtdbSeeded();
  const rawAllSchedules =
    await rtdbGet<Record<string, Record<string, ShiftScheduleRecord>>>(
      "shiftSchedules",
    );

  const indexTree: Record<string, Record<string, string>> = {};
  let indexedCount = 0;

  for (const [dateKey, dayMap] of Object.entries(rawAllSchedules || {})) {
    if (!dayMap || typeof dayMap !== "object") continue;
    for (const [shiftId, rec] of Object.entries(dayMap)) {
      if (!rec || typeof rec !== "object" || rec.status === "cancelled") {
        continue;
      }
      const date = rec.date || dateKey;
      const cid = rec.courierId;
      if (!cid || !date) continue;
      if (!indexTree[cid]) indexTree[cid] = {};
      indexTree[cid][date] = rec.shiftId || shiftId;
      indexedCount += 1;
    }
  }

  await rtdbMultiUpdate({
    scheduleIndex: indexTree,
  });

  return { indexedCount };
}

/**
 * Mengambil detail satu jadwal shift beserta catatan owner.
 * Kurir hanya dapat mengakses shift miliknya sendiri; Owner dapat mengakses seluruh shift.
 */
export async function getShiftScheduleDetail(
  actor: SafeKurirUser,
  shiftId: string,
): Promise<{ shift: WeeklyShiftItem } | { error: string; status: number }> {
  const canReadAny = hasPermission(actor.role, "schedules", "read-any");
  const canReadOwn = hasPermission(actor.role, "schedules", "read-own");
  if (!canReadAny && !canReadOwn) {
    return { error: "Akses ditolak.", status: 403 };
  }

  await ensureRtdbSeeded();
  const located = await locateShiftById(shiftId);
  if (!located) {
    return { error: "Jadwal shift tidak ditemukan.", status: 404 };
  }

  if (!canReadAny && located.record.courierId !== actor.id) {
    return {
      error:
        "Akses ditolak. Anda hanya dapat melihat jadwal shift milik Anda sendiri.",
      status: 403,
    };
  }

  const rawUsers =
    await rtdbGet<Record<string, Record<string, unknown>>>("users");
  const usersMap = normalizeUsersMap(rawUsers);
  const defaultTolerance = DEFAULT_SHIFT_RULES.lateToleranceMinutes;

  return {
    shift: toWeeklyShiftItem(located.record, usersMap, defaultTolerance),
  };
}
