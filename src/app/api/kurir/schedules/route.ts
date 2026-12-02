import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirAuth,
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import {
  createShiftSchedule,
  listSchedules,
} from "@/services/schedule.service";
import {
  scheduleQuerySchema,
  shiftScheduleCreateSchema,
} from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const rawQuery: Record<string, string> = {};
  for (const key of [
    "weekStart",
    "startDate",
    "endDate",
    "courierId",
    "includeCancelled",
  ] as const) {
    const val = request.nextUrl.searchParams.get(key)?.trim();
    if (val) rawQuery[key] = val;
  }

  const parsed = scheduleQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Parameter filter jadwal tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await listSchedules(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function POST(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    schedules: ["create"],
  });
  if ("response" in auth) return auth.response;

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

  const parsed = shiftScheduleCreateSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Data jadwal shift tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await createShiftSchedule(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json(
        { error: result.error, conflict: result.conflict ?? null },
        { status: result.status },
      ),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 201 }));
}
