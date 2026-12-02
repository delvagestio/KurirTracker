import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { cancelShiftSchedule } from "@/services/schedule.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ shiftId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    schedules: ["cancel"],
  });
  if ("response" in auth) return auth.response;

  const { shiftId } = await context.params;
  const result = await cancelShiftSchedule(auth.user, shiftId);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
