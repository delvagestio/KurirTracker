import { NextRequest, NextResponse } from "next/server";
import {
  ensureRtdbSeeded,
  flattenAttendanceRecords,
  normalizeAttendanceRecord,
  normalizeCheckpointLogRecord,
  normalizeUser,
  rtdbGet,
  rtdbQueryByChildEqual,
} from "@/lib/firebase-rtdb";
import { checkpointBelongsToShift } from "@/lib/geo-distance";
import { requireKurirAuth, withPrivateNoStore } from "@/lib/kurir-auth";
import { hasPermission } from "@/lib/permissions";
import { buildDefaultWorkSettings } from "@/services/courier-settings.service";
import { enrichAttendanceRecord } from "@/services/kurir.service";
import type { CourierWorkSettings } from "@/types/courier-settings";
import type { AttendanceRecord, KurirUser, RtdbSchema } from "@/types/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ attendanceId: string }> },
) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const { attendanceId } = await context.params;
  await ensureRtdbSeeded();

  // O(1) direct lookup terlebih dahulu pada `attendance/{attendanceId}`
  const directRaw = await rtdbGet<Record<string, unknown>>(
    `attendance/${attendanceId}`,
  );

  let record: AttendanceRecord | null = null;
  let courier: KurirUser | null = null;

  if (
    directRaw &&
    typeof directRaw === "object" &&
    typeof directRaw.userId === "string"
  ) {
    const rawCourier = await rtdbGet<Record<string, unknown>>(
      `users/${directRaw.userId}`,
    );
    const usersMap: Record<string, KurirUser> = {};
    if (rawCourier && typeof rawCourier === "object") {
      courier = normalizeUser(rawCourier, directRaw.userId);
      usersMap[courier.id] = courier;
    }
    record = normalizeAttendanceRecord(
      { id: attendanceId, ...directRaw },
      usersMap,
    );
  } else {
    // Fallback untuk data legacy nested `attendance/{YYYY-MM-DD}/{recordId}`
    const [rawAttendance, rawUsers] = await Promise.all([
      rtdbGet<RtdbSchema["attendance"]>("attendance"),
      rtdbGet<Record<string, Record<string, unknown>>>("users"),
    ]);
    const usersMap: Record<string, KurirUser> = {};
    for (const [uid, raw] of Object.entries(rawUsers || {})) {
      if (!raw || typeof raw !== "object") continue;
      const u = normalizeUser(raw, uid);
      usersMap[u.id] = u;
    }
    const allRecords = flattenAttendanceRecords(rawAttendance, usersMap);
    record = allRecords.find((r) => r.id === attendanceId) || null;
    if (record) {
      courier = usersMap[record.userId] || null;
    }
  }

  if (!record) {
    return withPrivateNoStore(
      NextResponse.json(
        { error: "Catatan absensi tidak ditemukan." },
        { status: 404 },
      ),
    );
  }

  const canReadAny = hasPermission(auth.user.role, "attendance", "read-any");
  if (!canReadAny && record.userId !== auth.user.id) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            "Akses ditolak. Anda hanya dapat melihat detail absensi sendiri.",
        },
        { status: 403 },
      ),
    );
  }

  const [rawSettings, rawCheckpoints] = await Promise.all([
    rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${record.userId}`),
    rtdbQueryByChildEqual<Record<string, unknown>>(
      "checkpointLogs",
      "userId",
      record.userId,
    ),
  ]);

  const settings = buildDefaultWorkSettings(record.userId, rawSettings);

  const shiftCheckpoints = Object.entries(rawCheckpoints || {})
    .filter(([, val]) => val && typeof val === "object")
    .map(([k, val]) => normalizeCheckpointLogRecord(val, k))
    .filter((cp) => checkpointBelongsToShift(cp, record))
    .sort(
      (a, b) =>
        (a.sequence ?? 0) - (b.sequence ?? 0) || a.waktu.localeCompare(b.waktu),
    );

  const enrichedUsersMap: Record<string, KurirUser> = courier
    ? { [courier.id]: courier }
    : {};
  const enrichedRecord = enrichAttendanceRecord(
    record,
    enrichedUsersMap,
    false,
    undefined,
    canReadAny,
  );

  return withPrivateNoStore(
    NextResponse.json(
      {
        record: enrichedRecord,
        checkpoints: shiftCheckpoints,
        courier: courier
          ? {
              id: courier.id,
              name: courier.name,
              employeeId: courier.employeeId,
              area: courier.area,
              phone: courier.phone,
              avatarUrl: courier.avatarUrl,
            }
          : null,
        settings: {
          workLocation: settings.workLocation,
          checkpoints: settings.checkpoints,
        },
        locationVerification: {
          clockIn: {
            status: record.locationStatus ?? "unconfigured",
            checkpointId: record.checkpointId ?? null,
            checkpointName: record.checkpointName ?? null,
            distanceMeters: record.clockInDistanceMeters ?? null,
            radiusMeters: record.checkpointRadiusMeters ?? null,
            lat: record.clockInLat,
            lng: record.clockInLng,
            accuracy: record.clockInAccuracy,
            address: record.clockInAddress,
            note: record.locationNote ?? null,
          },
          clockOut: record.clockOutAt
            ? {
                status: record.clockOutLocationStatus ?? "unconfigured",
                checkpointId: record.clockOutCheckpointId ?? null,
                checkpointName: record.clockOutCheckpointName ?? null,
                distanceMeters: record.clockOutDistanceMeters ?? null,
                radiusMeters: record.clockOutCheckpointRadiusMeters ?? null,
                lat: record.clockOutLat,
                lng: record.clockOutLng,
                accuracy: record.clockOutAccuracy,
                address: record.clockOutAddress,
              }
            : null,
        },
      },
      { status: 200 },
    ),
  );
}
