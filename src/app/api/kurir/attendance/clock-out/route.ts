import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import { performClockOut } from "@/services/kurir.service";
import { clockActionSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    attendance: ["clock-out"],
  });
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return withPrivateNoStore(
      NextResponse.json(
        { error: "Format body JSON tidak valid." },
        { status: 400 },
      ),
    );
  }

  const parsed = clockActionSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Data Clock-Out tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await performClockOut(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(
    NextResponse.json(
      {
        ...result,
        locationVerification: {
          status: result.record.clockOutLocationStatus ?? "unconfigured",
          checkpointId: result.record.clockOutCheckpointId ?? null,
          checkpointName: result.record.clockOutCheckpointName ?? null,
          distanceMeters: result.record.clockOutDistanceMeters ?? null,
          radiusMeters: result.record.clockOutCheckpointRadiusMeters ?? null,
        },
      },
      { status: 200 },
    ),
  );
}
