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
  calculateSegmentDistance,
  checkpointBelongsToShift,
} from "@/lib/geo-distance";
import { hasPermission } from "@/lib/permissions";
import { createAuditLogEntry } from "@/services/auth.service";
import type {
  AttendanceRecord,
  CheckpointLogRecord,
  KurirUser,
  RouteLegSummary,
  SafeKurirUser,
} from "@/types/kurir";
import type { CheckpointScanInput } from "@/validators/kurir";

export async function createCheckpointScan(
  actor: SafeKurirUser,
  input: CheckpointScanInput,
): Promise<{ record: CheckpointLogRecord } | { error: string; status: number }> {
  if (!hasPermission(actor.role, "checkpoints", "scan")) {
    return {
      error: "Hanya kurir yang dapat melakukan scan checkpoint.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();

  // Wajib sudah Clock-In (memiliki shift aktif yang belum Clock-Out)
  const [rawUserAttendance, rawUserLogs] = await Promise.all([
    rtdbQueryByChildEqual<AttendanceRecord>("attendance", "userId", actor.id),
    rtdbQueryByChildEqual<Record<string, unknown>>(
      "checkpointLogs",
      "userId",
      actor.id,
    ),
  ]);

  const usersMap: Record<string, KurirUser> = { [actor.id]: actor };
  const allAttendance = flattenAttendanceRecords(
    rawUserAttendance,
    usersMap,
  ).sort(
    (a, b) => new Date(b.clockInAt).getTime() - new Date(a.clockInAt).getTime(),
  );

  const openShift = allAttendance.find(
    (r) => r.userId === actor.id && !r.clockOutAt,
  );
  if (!openShift) {
    return {
      error:
        "Anda harus melakukan Clock-In terlebih dahulu sebelum merekam Checkpoint.",
      status: 409,
    };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const todayStr = formatDateYmd(now);
  const id = `chk-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const lat = Number(input.lat.toFixed(6));
  const lng = Number(input.lng.toFixed(6));
  const accuracy =
    typeof input.accuracy === "number" && Number.isFinite(input.accuracy)
      ? Math.max(0, Math.round(input.accuracy))
      : 0;

  // Ambil checkpoint sebelumnya dalam shift aktif ini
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
  const sequence = shiftCheckpoints.length + 1;
  const prevLat = lastCp ? lastCp.lat : openShift.clockInLat;
  const prevLng = lastCp ? lastCp.lng : openShift.clockInLng;
  const prevLabel = lastCp
    ? lastCp.locationLabel
    : openShift.clockInAddress || "Titik Clock-In";
  const prevCumulative = lastCp
    ? (lastCp.cumulativeDistanceMeters ?? 0)
    : 0;

  const seg = await calculateSegmentDistance(
    { lat: prevLat, lng: prevLng },
    { lat, lng },
  );
  const cumulativeDistanceMeters = prevCumulative + seg.distanceMeters;
  const locationLabel =
    input.locationLabel?.trim() || `Checkpoint #${sequence}`;

  const record: CheckpointLogRecord = {
    id,
    userId: actor.id,
    courierName: actor.name,
    employeeId: actor.employeeId,
    attendanceId: openShift.id,
    shiftId: openShift.shiftId,
    sequence,
    date: openShift.date || todayStr,
    tanggal: openShift.date || todayStr,
    waktu: nowIso,
    lat,
    lng,
    accuracy,
    locationLabel,
    note: input.note?.trim() || null,
    photoDataUrl: input.photoDataUrl,
    prevLat,
    prevLng,
    prevLabel,
    distanceFromPrevMeters: seg.distanceMeters,
    cumulativeDistanceMeters,
    distanceMethod: seg.method,
    createdAt: nowIso,
  };

  // Bangun ulang routeLegs ringan pada attendance shift aktif
  const existingLegs: RouteLegSummary[] =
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

  const nextLegs: RouteLegSummary[] = [
    ...existingLegs,
    {
      type: "checkpoint",
      sequence,
      checkpointLogId: id,
      label: locationLabel,
      time: nowIso,
      lat,
      lng,
      distanceFromPrevMeters: seg.distanceMeters,
      cumulativeDistanceMeters,
      distanceMethod: seg.method,
    },
  ];

  const updatedAttendance: AttendanceRecord = {
    ...openShift,
    checkpointCount: sequence,
    totalDistanceMeters: cumulativeDistanceMeters,
    routeLegs: nextLegs,
  };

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
      distanceFromPrevMeters: seg.distanceMeters,
      cumulativeDistanceMeters,
      distanceMethod: seg.method,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`checkpointLogs/${id}`]: record,
    [`attendance/${openShift.id}/checkpointCount`]: sequence,
    [`attendance/${openShift.id}/totalDistanceMeters`]: cumulativeDistanceMeters,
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
