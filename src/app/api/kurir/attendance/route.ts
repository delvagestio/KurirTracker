import { NextRequest, NextResponse } from "next/server";
import { requireKurirAuth, withPrivateNoStore } from "@/lib/kurir-auth";
import { listAttendanceRecords } from "@/services/kurir.service";
import { attendanceQuerySchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const rawQuery: Record<string, string> = {};
  for (const key of [
    "courierId",
    "startDate",
    "endDate",
    "activity",
  ] as const) {
    const val = request.nextUrl.searchParams.get(key)?.trim();
    if (val) rawQuery[key] = val;
  }

  const parsed = attendanceQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Parameter filter absensi tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const data = await listAttendanceRecords(auth.user, parsed.data);
  return withPrivateNoStore(NextResponse.json(data, { status: 200 }));
}
