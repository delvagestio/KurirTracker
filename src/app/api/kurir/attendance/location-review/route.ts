import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import { listAttendanceRecords } from "@/services/kurir.service";
import { attendanceQuerySchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    attendance: ["read-any"],
  });
  if ("response" in auth) return auth.response;

  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date") || undefined;
  const rawQuery = {
    courierId: searchParams.get("courierId") || undefined,
    startDate: searchParams.get("startDate") || dateParam,
    endDate: searchParams.get("endDate") || dateParam,
    activity: searchParams.get("activity") || undefined,
    locationStatus: searchParams.get("locationStatus") || undefined,
  };

  const parsed = attendanceQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Parameter tinjauan lokasi absensi tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  // Ambil semua record pada rentang tanggal untuk menghitung ringkasan akurat
  const allInRange = await listAttendanceRecords(auth.user, {
    courierId: parsed.data.courierId,
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate,
    activity: parsed.data.activity,
  });

  const summary = {
    total: allInRange.records.length,
    valid: 0,
    outsideRadius: 0,
    locationUnavailable: 0,
    unconfigured: 0,
  };

  for (const r of allInRange.records) {
    const status = r.locationStatus ?? "unconfigured";
    if (status === "valid") summary.valid += 1;
    else if (status === "outside_radius") summary.outsideRadius += 1;
    else if (status === "location_unavailable")
      summary.locationUnavailable += 1;
    else summary.unconfigured += 1;
  }

  const filtered =
    parsed.data.locationStatus && parsed.data.locationStatus !== "all"
      ? allInRange.records.filter(
          (r) =>
            (r.locationStatus ?? "unconfigured") ===
              parsed.data.locationStatus ||
            r.clockOutLocationStatus === parsed.data.locationStatus,
        )
      : allInRange.records;

  return withPrivateNoStore(
    NextResponse.json(
      {
        records: filtered,
        summary,
      },
      { status: 200 },
    ),
  );
}
