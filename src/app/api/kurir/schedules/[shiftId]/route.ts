import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirAuth,
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import {
  cancelShiftSchedule,
  getShiftScheduleDetail,
  updateShiftSchedule,
} from "@/services/schedule.service";
import { shiftScheduleUpdateSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ shiftId: string }> },
) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const { shiftId } = await context.params;
  const result = await getShiftScheduleDetail(auth.user, shiftId);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ shiftId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    schedules: ["update"],
  });
  if ("response" in auth) return auth.response;

  const { shiftId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return withPrivateNoStore(
      NextResponse.json(
        { error: "Payload JSON tidak valid." },
        { status: 400 },
      ),
    );
  }

  const parsed = shiftScheduleUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Perubahan jadwal shift tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await updateShiftSchedule(auth.user, shiftId, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json(
        { error: result.error, conflict: result.conflict ?? null },
        { status: result.status },
      ),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function DELETE(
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
