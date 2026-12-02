import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import { performClockIn } from "@/services/kurir.service";
import { clockActionSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    attendance: ["clock-in"],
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
            parsed.error.issues[0]?.message || "Data Clock-In tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await performClockIn(auth.user, parsed.data);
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
          status: result.record.locationStatus ?? "unconfigured",
          checkpointId: result.record.checkpointId ?? null,
          checkpointName: result.record.checkpointName ?? null,
          distanceMeters: result.record.clockInDistanceMeters ?? null,
          radiusMeters: result.record.checkpointRadiusMeters ?? null,
          note: result.record.locationNote ?? null,
        },
      },
      { status: 201 },
    ),
  );
}
