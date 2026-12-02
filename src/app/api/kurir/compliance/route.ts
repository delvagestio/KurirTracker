import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { getComplianceBoard } from "@/services/compliance.service";
import { complianceQuerySchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    attendance: ["read-any"],
  });
  if ("response" in auth) return auth.response;

  const rawQuery: Record<string, string> = {};
  for (const key of ["date", "courierId", "status"] as const) {
    const val = request.nextUrl.searchParams.get(key)?.trim();
    if (val) rawQuery[key] = val;
  }

  const parsed = complianceQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Parameter filter papan kesesuaian tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await getComplianceBoard(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result.board, { status: 200 }));
}
