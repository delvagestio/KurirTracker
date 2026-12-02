import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { cancelLeaveRequest } from "@/services/leave.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    leaves: ["cancel-own"],
  });
  if ("response" in auth) return auth.response;

  const { requestId } = await context.params;
  const result = await cancelLeaveRequest(auth.user, requestId);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
