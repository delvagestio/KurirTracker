import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { getMyScheduleOverview } from "@/services/schedule.service";
import { myScheduleQuerySchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    schedules: ["read-own"],
  });
  if ("response" in auth) return auth.response;

  const rawQuery: Record<string, string> = {};
  for (const key of ["daysAhead", "month", "startDate", "endDate"] as const) {
    const val = request.nextUrl.searchParams.get(key)?.trim();
    if (val) rawQuery[key] = val;
  }
  const parsed = myScheduleQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Parameter jadwal tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await getMyScheduleOverview(auth.user, {
    daysAhead: parsed.data.daysAhead,
    month: parsed.data.month,
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate,
  });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
