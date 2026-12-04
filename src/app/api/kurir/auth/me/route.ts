import { NextRequest, NextResponse } from "next/server";
import { sanitizeUserForActor } from "@/lib/firebase-rtdb";
import { requireKurirAuth, withPrivateNoStore } from "@/lib/kurir-auth";
import { getDefaultHomeRoute } from "@/lib/kurir-routes";
import { getProfileCompletenessReport } from "@/services/account.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const safeUser = sanitizeUserForActor(auth.user);
  return withPrivateNoStore(
    NextResponse.json(
      {
        user: safeUser,
        redirectTo: getDefaultHomeRoute(safeUser.role),
        profileCompleteness: getProfileCompletenessReport(safeUser),
      },
      { status: 200 },
    ),
  );
}
