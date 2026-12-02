import { NextRequest, NextResponse } from "next/server";
import { requireKurirAuth, withPrivateNoStore } from "@/lib/kurir-auth";
import { getDefaultHomeRoute } from "@/lib/kurir-routes";
import { getProfileCompletenessReport } from "@/services/account.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  return withPrivateNoStore(
    NextResponse.json(
      {
        user: auth.user,
        redirectTo: getDefaultHomeRoute(auth.user.role),
        profileCompleteness: getProfileCompletenessReport(auth.user),
      },
      { status: 200 },
    ),
  );
}
