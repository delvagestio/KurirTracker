import { NextRequest, NextResponse } from "next/server";
import { requireKurirAuth, withPrivateNoStore } from "@/lib/kurir-auth";
import { getOwnProfile, updateOwnProfile } from "@/services/account.service";
import { updateProfileSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const result = await getOwnProfile(auth.user);
  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function PATCH(request: NextRequest) {
  const auth = await requireKurirAuth(request);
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

  // Schema `.strict()` menolak field terkunci (role, employeeId, dailyRate, statusAktif, email)
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload pembaruan profil tidak valid atau menyertakan field terkunci.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await updateOwnProfile(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
