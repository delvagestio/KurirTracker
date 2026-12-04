import "server-only";
import crypto from "node:crypto";
import {
  ensureRtdbSeeded,
  flattenAttendanceRecords,
  normalizeUser,
  rtdbGet,
  rtdbMultiUpdate,
} from "@/lib/firebase-rtdb";
import { addDaysYmd } from "@/lib/schedule-helpers";
import { hasPermission } from "@/lib/permissions";
import { createAuditLogEntry } from "@/services/auth.service";
import type {
  KurirUser,
  LeaveIndexEntry,
  LeaveRequestRecord,
  LeaveRequestStatus,
  SafeKurirUser,
  ShiftScheduleRecord,
} from "@/types/kurir";
import type {
  LeaveDecisionInput,
  LeaveRequestCreateInput,
} from "@/validators/kurir";

export interface AffectedShiftSummary {
  shiftId: string;
  date: string;
  startTime: string;
  endTime: string;
}

export interface LeaveDecisionInfo {
  status: LeaveRequestStatus;
  label: string;
  reviewedBy: string | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  isLocked: boolean;
}

export interface EnrichedLeaveRequest extends LeaveRequestRecord {
  courierName: string;
  employeeId: string;
  area: string;
  reviewerName: string | null;
  decision: LeaveDecisionInfo;
  daysCount: number;
  affectedShiftsCount: number;
  affectedShifts: AffectedShiftSummary[];
  hasAttendanceConflict: boolean;
  attendanceConflictDates: string[];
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

/**
 * Menguraikan rentang tanggal inklusif `startDate..endDate` menjadi array `YYYY-MM-DD`.
 */
export function expandDateRangeYmd(
  startDate: string,
  endDate: string,
  maxDays = 31,
): string[] {
  const dates: string[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < maxDays) {
    dates.push(cursor);
    cursor = addDaysYmd(cursor, 1);
    guard += 1;
  }
  return dates;
}

/**
 * Memeriksa apakah pengajuan izin baru beririsan dengan pengajuan `pending` atau `approved`
 * milik kurir yang sama.
 */
export function findOverlappingLeaveRecord(
  courierRequests: Record<string, LeaveRequestRecord> | null | undefined,
  candidate: { startDate: string; endDate: string; excludeId?: string },
): LeaveRequestRecord | null {
  if (!courierRequests || typeof courierRequests !== "object") return null;

  for (const [id, req] of Object.entries(courierRequests)) {
    if (!req || typeof req !== "object") continue;
    if (req.status !== "pending" && req.status !== "approved") continue;
    const reqId = req.id || id;
    if (candidate.excludeId && reqId === candidate.excludeId) continue;
    if (
      candidate.startDate <= req.endDate &&
      req.startDate <= candidate.endDate
    ) {
      return { ...req, id: reqId };
    }
  }
  return null;
}

/**
 * Membangun ulang `leaveIndex/{YYYY-MM-DD}/{requestId}` secara idempoten dari `leaveRequests`.
 */
export async function rebuildLeaveIndexFromRequests(): Promise<{
  indexedEntries: number;
}> {
  await ensureRtdbSeeded();
  const rawAllLeaves =
    await rtdbGet<Record<string, Record<string, LeaveRequestRecord>>>(
      "leaveRequests",
    );

  const indexTree: Record<string, Record<string, LeaveIndexEntry>> = {};
  let indexedEntries = 0;

  for (const [courierId, reqs] of Object.entries(rawAllLeaves || {})) {
    if (!reqs || typeof reqs !== "object") continue;
    for (const [reqId, req] of Object.entries(reqs)) {
      if (!req || typeof req !== "object") continue;
      const dates = expandDateRangeYmd(req.startDate, req.endDate);
      const id = req.id || reqId;
      for (const date of dates) {
        if (!indexTree[date]) indexTree[date] = {};
        indexTree[date][id] = {
          requestId: id,
          courierId: req.courierId || courierId,
          status: req.status,
          type: req.type,
          updatedAt: req.updatedAt,
        };
        indexedEntries += 1;
      }
    }
  }

  await rtdbMultiUpdate({
    leaveIndex: indexTree,
  });

  return { indexedEntries };
}

const DECISION_LABELS: Record<LeaveRequestStatus, string> = {
  pending: "Menunggu Persetujuan",
  approved: "Disetujui",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
};

function enrichLeaveRecord(
  req: LeaveRequestRecord,
  usersMap: Record<string, KurirUser>,
  rawAllSchedules: Record<string, Record<string, ShiftScheduleRecord>> | null,
  attendanceDatesByCourier: Map<string, Set<string>>,
): EnrichedLeaveRequest {
  const courier = usersMap[req.courierId];
  const reviewer = req.reviewedBy ? usersMap[req.reviewedBy] : null;
  const reviewerName = reviewer?.name || req.reviewedBy || null;
  const dates = expandDateRangeYmd(req.startDate, req.endDate);
  const courierAttDates = attendanceDatesByCourier.get(req.courierId);

  const affectedShifts: AffectedShiftSummary[] = [];
  const attendanceConflictDates: string[] = [];

  for (const date of dates) {
    const daySchedules = rawAllSchedules?.[date];
    if (daySchedules && typeof daySchedules === "object") {
      for (const [key, sch] of Object.entries(daySchedules)) {
        if (
          sch &&
          typeof sch === "object" &&
          sch.courierId === req.courierId &&
          sch.status !== "cancelled"
        ) {
          affectedShifts.push({
            shiftId: sch.shiftId || key,
            date: sch.date || date,
            startTime: sch.startTime,
            endTime: sch.endTime,
          });
        }
      }
    }
    if (courierAttDates?.has(date)) {
      attendanceConflictDates.push(date);
    }
  }

  return {
    ...req,
    courierName: courier?.name || "Kurir",
    employeeId: courier?.employeeId || "-",
    area: courier?.area || "-",
    reviewerName,
    decision: {
      status: req.status,
      label: DECISION_LABELS[req.status] || req.status,
      reviewedBy: req.reviewedBy ?? null,
      reviewerName,
      reviewedAt: req.reviewedAt ?? null,
      reviewNote: req.reviewNote ?? null,
      isLocked: req.status !== "pending",
    },
    daysCount: dates.length,
    affectedShiftsCount: affectedShifts.length,
    affectedShifts,
    hasAttendanceConflict: attendanceConflictDates.length > 0,
    attendanceConflictDates,
  };
}

/**
 * Mengambil daftar pengajuan izin (Owner: seluruh kurir; Kurir: milik sendiri).
 */
export async function listLeaveRequests(
  actor: SafeKurirUser,
  filters: { status?: LeaveRequestStatus; courierId?: string } = {},
): Promise<
  { requests: EnrichedLeaveRequest[] } | { error: string; status: number }
> {
  const canReadAny = hasPermission(actor.role, "leaves", "read-any");
  const canReadOwn = hasPermission(actor.role, "leaves", "read-own");
  if (!canReadAny && !canReadOwn) {
    return { error: "Akses ditolak.", status: 403 };
  }

  await ensureRtdbSeeded();

  const scopedCourierId = canReadAny ? filters.courierId : actor.id;

  const [rawUsers, rawLeaves, rawSchedules, rawAttendance] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, Record<string, LeaveRequestRecord>>>(
      "leaveRequests",
    ),
    rtdbGet<Record<string, Record<string, ShiftScheduleRecord>>>(
      "shiftSchedules",
    ),
    rtdbGet<Record<string, unknown>>("attendance"),
  ]);

  const usersMap = normalizeUsersMap(rawUsers);
  const allAttendance = flattenAttendanceRecords(rawAttendance);
  const attDatesByCourier = new Map<string, Set<string>>();
  for (const att of allAttendance) {
    let set = attDatesByCourier.get(att.userId);
    if (!set) {
      set = new Set<string>();
      attDatesByCourier.set(att.userId, set);
    }
    set.add(att.date);
  }

  const results: EnrichedLeaveRequest[] = [];
  for (const [cid, reqMap] of Object.entries(rawLeaves || {})) {
    if (scopedCourierId && cid !== scopedCourierId) continue;
    if (!reqMap || typeof reqMap !== "object") continue;
    for (const [reqId, req] of Object.entries(reqMap)) {
      if (!req || typeof req !== "object") continue;
      if (filters.status && req.status !== filters.status) continue;
      results.push(
        enrichLeaveRecord(
          { ...req, id: req.id || reqId, courierId: req.courierId || cid },
          usersMap,
          rawSchedules,
          attDatesByCourier,
        ),
      );
    }
  }

  results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { requests: results };
}

/**
 * Membuat pengajuan izin/cuti baru oleh kurir dengan validasi anti-duplikasi & indeks atomik.
 */
export async function createLeaveRequest(
  actor: SafeKurirUser,
  input: LeaveRequestCreateInput,
): Promise<
  | { request: EnrichedLeaveRequest }
  | { error: string; status: number; overlap?: LeaveRequestRecord }
> {
  if (!hasPermission(actor.role, "leaves", "create")) {
    return {
      error: "Akses ditolak. Hanya Kurir yang dapat mengajukan izin/cuti.",
      status: 403,
    };
  }

  const dates = expandDateRangeYmd(input.startDate, input.endDate, 32);
  if (dates.length === 0) {
    return {
      error: "Tanggal mulai tidak boleh lebih besar dari tanggal selesai.",
      status: 422,
    };
  }
  if (dates.length > 30) {
    return {
      error: "Rentang izin maksimal 30 hari per pengajuan.",
      status: 422,
    };
  }

  await ensureRtdbSeeded();

  const [rawUsers, ownLeaves, rawSchedules, rawAttendance] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, LeaveRequestRecord>>(`leaveRequests/${actor.id}`),
    rtdbGet<Record<string, Record<string, ShiftScheduleRecord>>>(
      "shiftSchedules",
    ),
    rtdbGet<Record<string, unknown>>("attendance"),
  ]);

  const overlap = findOverlappingLeaveRecord(ownLeaves, {
    startDate: input.startDate,
    endDate: input.endDate,
  });
  if (overlap) {
    return {
      error: `Pengajuan beririsan dengan pengajuan ${overlap.type} (${overlap.startDate} s.d. ${overlap.endDate}) yang berstatus ${overlap.status}.`,
      status: 409,
      overlap,
    };
  }

  const nowIso = new Date().toISOString();
  const id = `lv_${input.startDate.replace(/-/g, "")}_${crypto.randomBytes(4).toString("hex")}`;

  const record: LeaveRequestRecord = {
    id,
    courierId: actor.id,
    startDate: input.startDate,
    endDate: input.endDate,
    type: input.type,
    reason: input.reason.trim(),
    status: "pending",
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "leave_request",
    {
      requestId: id,
      type: record.type,
      startDate: record.startDate,
      endDate: record.endDate,
    },
    nowIso,
  );

  const updates: Record<string, unknown> = {
    [`leaveRequests/${actor.id}/${id}`]: record,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  };

  for (const date of dates) {
    const idxEntry: LeaveIndexEntry = {
      requestId: id,
      courierId: actor.id,
      status: "pending",
      type: record.type,
      updatedAt: nowIso,
    };
    updates[`leaveIndex/${date}/${id}`] = idxEntry;
  }

  await rtdbMultiUpdate(updates);

  const usersMap = normalizeUsersMap(rawUsers);
  const allAttendance = flattenAttendanceRecords(rawAttendance);
  const attDatesByCourier = new Map<string, Set<string>>();
  for (const att of allAttendance) {
    if (att.userId !== actor.id) continue;
    let set = attDatesByCourier.get(att.userId);
    if (!set) {
      set = new Set<string>();
      attDatesByCourier.set(att.userId, set);
    }
    set.add(att.date);
  }

  return {
    request: enrichLeaveRecord(
      record,
      usersMap,
      rawSchedules,
      attDatesByCourier,
    ),
  };
}

async function locateLeaveRequestById(
  requestId: string,
): Promise<{ courierId: string; record: LeaveRequestRecord } | null> {
  const rawLeaves =
    await rtdbGet<Record<string, Record<string, LeaveRequestRecord>>>(
      "leaveRequests",
    );
  for (const [courierId, reqMap] of Object.entries(rawLeaves || {})) {
    if (!reqMap || typeof reqMap !== "object") continue;
    const found = reqMap[requestId];
    if (found && typeof found === "object") {
      return {
        courierId: found.courierId || courierId,
        record: {
          ...found,
          id: found.id || requestId,
          courierId: found.courierId || courierId,
        },
      };
    }
  }
  return null;
}

/**
 * Mengambil detail satu pengajuan izin (Kurir: hanya milik sendiri; Owner: semua).
 */
export async function getLeaveRequestDetail(
  actor: SafeKurirUser,
  requestId: string,
): Promise<
  { request: EnrichedLeaveRequest } | { error: string; status: number }
> {
  const canReadAny = hasPermission(actor.role, "leaves", "read-any");
  const canReadOwn = hasPermission(actor.role, "leaves", "read-own");
  if (!canReadAny && !canReadOwn) {
    return { error: "Akses ditolak.", status: 403 };
  }

  await ensureRtdbSeeded();
  const located = await locateLeaveRequestById(requestId);
  if (!located) {
    return { error: "Pengajuan izin tidak ditemukan.", status: 404 };
  }

  if (!canReadAny && located.courierId !== actor.id) {
    return {
      error:
        "Akses ditolak. Anda hanya dapat melihat pengajuan izin milik Anda sendiri.",
      status: 403,
    };
  }

  const [rawUsers, rawSchedules, rawAttendance] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, Record<string, ShiftScheduleRecord>>>(
      "shiftSchedules",
    ),
    rtdbGet<Record<string, unknown>>("attendance"),
  ]);
  const usersMap = normalizeUsersMap(rawUsers);
  const allAttendance = flattenAttendanceRecords(rawAttendance);
  const attDatesByCourier = new Map<string, Set<string>>();
  for (const att of allAttendance) {
    if (att.userId !== located.courierId) continue;
    let set = attDatesByCourier.get(att.userId);
    if (!set) {
      set = new Set<string>();
      attDatesByCourier.set(att.userId, set);
    }
    set.add(att.date);
  }

  return {
    request: enrichLeaveRecord(
      located.record,
      usersMap,
      rawSchedules,
      attDatesByCourier,
    ),
  };
}

/**
 * Membatalkan pengajuan izin milik kurir sendiri selama status masih `pending`.
 */
export async function cancelLeaveRequest(
  actor: SafeKurirUser,
  requestId: string,
): Promise<
  { request: LeaveRequestRecord } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "leaves", "cancel-own")) {
    return {
      error:
        "Akses ditolak. Hanya kurir pengaju yang dapat membatalkan pengajuan.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const located = await locateLeaveRequestById(requestId);
  if (!located) {
    return { error: "Pengajuan izin tidak ditemukan.", status: 404 };
  }
  if (located.courierId !== actor.id) {
    return {
      error: "Anda tidak dapat membatalkan pengajuan milik kurir lain.",
      status: 403,
    };
  }
  if (located.record.status !== "pending") {
    return {
      error: `Pengajuan berstatus ${located.record.status} tidak dapat dibatalkan.`,
      status: 409,
    };
  }

  const nowIso = new Date().toISOString();
  const updated: LeaveRequestRecord = {
    ...located.record,
    status: "cancelled",
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "leave_cancel",
    { requestId: updated.id },
    nowIso,
  );

  const updates: Record<string, unknown> = {
    [`leaveRequests/${updated.courierId}/${updated.id}`]: updated,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  };
  for (const date of expandDateRangeYmd(updated.startDate, updated.endDate)) {
    updates[`leaveIndex/${date}/${updated.id}`] = {
      requestId: updated.id,
      courierId: updated.courierId,
      status: "cancelled",
      type: updated.type,
      updatedAt: nowIso,
    } satisfies LeaveIndexEntry;
  }

  await rtdbMultiUpdate(updates);
  return { request: updated };
}

const decisionLocks = new Set<string>();

/**
 * Menyetujui atau menolak pengajuan izin (khusus Owner) dengan kunci anti-balapan (idempotent/lock).
 */
export async function reviewLeaveRequest(
  actor: SafeKurirUser,
  requestId: string,
  input: LeaveDecisionInput,
): Promise<
  { request: LeaveRequestRecord } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "leaves", "review")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat meninjau pengajuan izin.",
      status: 403,
    };
  }

  if (
    input.decision === "rejected" &&
    (!input.reviewNote || input.reviewNote.trim().length < 3)
  ) {
    return {
      error: "Catatan/alasan penolakan wajib diisi minimal 3 karakter.",
      status: 422,
    };
  }

  if (decisionLocks.has(requestId)) {
    return {
      error: "Pengajuan ini sedang diproses. Coba lagi sebentar.",
      status: 409,
    };
  }

  decisionLocks.add(requestId);
  try {
    await ensureRtdbSeeded();
    const located = await locateLeaveRequestById(requestId);
    if (!located) {
      return { error: "Pengajuan izin tidak ditemukan.", status: 404 };
    }
    if (located.record.status !== "pending") {
      return {
        error: `Pengajuan ini sudah berstatus ${located.record.status} dan terkunci sehingga tidak dapat diputuskan ulang.`,
        status: 409,
      };
    }

    const nowIso = new Date().toISOString();
    const updated: LeaveRequestRecord = {
      ...located.record,
      status: input.decision,
      reviewedBy: actor.id,
      reviewedAt: nowIso,
      reviewNote: input.reviewNote?.trim() || null,
      updatedAt: nowIso,
    };

    const auditEntry = createAuditLogEntry(
      actor.id,
      input.decision === "approved" ? "leave_approve" : "leave_reject",
      {
        requestId: updated.id,
        courierId: updated.courierId,
        decision: input.decision,
        reviewNote: updated.reviewNote,
      },
      nowIso,
    );

    const updates: Record<string, unknown> = {
      [`leaveRequests/${updated.courierId}/${updated.id}`]: updated,
      [`auditLog/${auditEntry.id}`]: auditEntry,
    };
    for (const date of expandDateRangeYmd(updated.startDate, updated.endDate)) {
      updates[`leaveIndex/${date}/${updated.id}`] = {
        requestId: updated.id,
        courierId: updated.courierId,
        status: updated.status,
        type: updated.type,
        updatedAt: nowIso,
      } satisfies LeaveIndexEntry;
    }

    await rtdbMultiUpdate(updates);
    return { request: updated };
  } finally {
    decisionLocks.delete(requestId);
  }
}
