import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  extractTokenWithSource,
  verifySameOriginMutation,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { logoutSession } from "@/services/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const { token, source } = extractTokenWithSource(request);
  if (source === "cookie") {
    const csrfError = verifySameOriginMutation(request);
    if (csrfError) return csrfError;
  }

  await logoutSession(token);

  const response = withPrivateNoStore(
    NextResponse.json({ ok: true }, { status: 200 }),
  );
  clearSessionCookie(response, request);
  return response;
}
