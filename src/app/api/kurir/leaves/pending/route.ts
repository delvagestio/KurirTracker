import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { listLeaveRequests } from "@/services/leave.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Endpoint khusus Owner: mengambil antrean pengajuan izin berstatus `pending`
 * diurutkan dari yang paling lama menunggu (FIFO).
 */
export async function GET(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    leaves: ["review"],
  });
  if ("response" in auth) return auth.response;

  const result = await listLeaveRequests(auth.user, { status: "pending" });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  const ordered = [...result.requests].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );

  return withPrivateNoStore(
    NextResponse.json(
      { pendingCount: ordered.length, requests: ordered },
      { status: 200 },
    ),
  );
}
