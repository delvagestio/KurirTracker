import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirAuth,
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import {
  createLeaveRequest,
  listLeaveRequests,
} from "@/services/leave.service";
import {
  leaveQuerySchema,
  leaveRequestCreateSchema,
} from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const rawQuery: Record<string, string> = {};
  for (const key of ["status", "courierId"] as const) {
    const val = request.nextUrl.searchParams.get(key)?.trim();
    if (val) rawQuery[key] = val;
  }

  const parsed = leaveQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Parameter filter pengajuan izin tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await listLeaveRequests(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function POST(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    leaves: ["create"],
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

  const parsed = leaveRequestCreateSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Data pengajuan izin/cuti tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await createLeaveRequest(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json(
        { error: result.error, overlap: result.overlap ?? null },
        { status: result.status },
      ),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 201 }));
}
