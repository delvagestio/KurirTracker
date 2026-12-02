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

  const rawDays = request.nextUrl.searchParams.get("daysAhead")?.trim();
  const parsed = myScheduleQuerySchema.safeParse(
    rawDays ? { daysAhead: rawDays } : {},
  );
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Parameter daysAhead tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await getMyScheduleOverview(
    auth.user,
    parsed.data.daysAhead ?? 7,
  );
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
