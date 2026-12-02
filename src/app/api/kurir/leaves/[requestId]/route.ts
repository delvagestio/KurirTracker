import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirAuth,
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import {
  cancelLeaveRequest,
  getLeaveRequestDetail,
  reviewLeaveRequest,
} from "@/services/leave.service";
import { leaveDecisionSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const { requestId } = await context.params;
  const result = await getLeaveRequestDetail(auth.user, requestId);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    leaves: ["review"],
  });
  if ("response" in auth) return auth.response;

  const { requestId } = await context.params;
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

  const parsed = leaveDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload keputusan izin tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await reviewLeaveRequest(auth.user, requestId, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function DELETE(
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
