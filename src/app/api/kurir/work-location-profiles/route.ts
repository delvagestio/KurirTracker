import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirAuth,
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import {
  createWorkLocationProfile,
  listWorkLocationProfiles,
} from "@/services/work-location-profile.service";
import { createWorkLocationProfileSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const result = await listWorkLocationProfiles(auth.user);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function POST(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    couriers: ["manage"],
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

  const parsed = createWorkLocationProfileSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload profil lokasi kerja tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await createWorkLocationProfile(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 201 }));
}
