import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirAuth,
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import {
  createCheckpointScan,
  listCheckpointScans,
} from "@/services/checkpoint-log.service";
import { checkpointScanSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const courierId =
    request.nextUrl.searchParams.get("courierId")?.trim() || undefined;
  const date = request.nextUrl.searchParams.get("date")?.trim() || undefined;
  const startDate =
    request.nextUrl.searchParams.get("startDate")?.trim() || undefined;
  const endDate =
    request.nextUrl.searchParams.get("endDate")?.trim() || undefined;
  const attendanceId =
    request.nextUrl.searchParams.get("attendanceId")?.trim() || undefined;

  const result = await listCheckpointScans(auth.user, {
    courierId,
    date,
    startDate,
    endDate,
    attendanceId,
  });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function POST(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    checkpoints: ["scan"],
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

  const parsed = checkpointScanSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Data scan checkpoint tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await createCheckpointScan(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 201 }));
}
