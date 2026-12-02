import { NextRequest, NextResponse } from "next/server";
import {
  ensureRtdbSeeded,
  flattenAttendanceRecords,
  normalizeSlaConfig,
  normalizeUser,
  rtdbGet,
} from "@/lib/firebase-rtdb";
import { requireKurirAuth, withPrivateNoStore } from "@/lib/kurir-auth";
import { hasPermission } from "@/lib/permissions";
import { buildDefaultWorkSettings } from "@/services/courier-settings.service";
import type { CourierWorkSettings } from "@/types/courier-settings";
import type { KurirUser, RtdbSchema, SlaConfig } from "@/types/kurir";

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

  const [rawAttendance, rawUsers, rawSla] = await Promise.all([
    rtdbGet<RtdbSchema["attendance"]>("attendance"),
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Partial<SlaConfig>>("slaConfig"),
  ]);

  const usersMap: Record<string, KurirUser> = {};
  for (const [uid, raw] of Object.entries(rawUsers || {})) {
    if (!raw || typeof raw !== "object") continue;
    const u = normalizeUser(raw, uid);
    usersMap[u.id] = u;
  }

  const slaConfig = normalizeSlaConfig(rawSla);
  const allRecords = flattenAttendanceRecords(rawAttendance, usersMap, slaConfig);
  const record = allRecords.find((r) => r.id === attendanceId);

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
        { error: "Akses ditolak. Anda hanya dapat melihat detail absensi sendiri." },
        { status: 403 },
      ),
    );
  }

  const rawSettings = await rtdbGet<Partial<CourierWorkSettings>>(
    `courierSettings/${record.userId}`,
  );
  const courier = usersMap[record.userId] || null;
  const settings = buildDefaultWorkSettings(
    record.userId,
    slaConfig,
    rawSettings,
  );

  return withPrivateNoStore(
    NextResponse.json(
      {
        record,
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
