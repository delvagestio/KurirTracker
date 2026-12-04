import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import {
  deleteWorkLocationProfile,
  updateWorkLocationProfile,
} from "@/services/work-location-profile.service";
import {
  updateWorkLocationProfileSchema,
  workLocationProfileIdParamSchema,
} from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ profileId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    couriers: ["manage"],
  });
  if ("response" in auth) return auth.response;

  const { profileId: rawProfileId } = await context.params;
  const parsedId = workLocationProfileIdParamSchema.safeParse(rawProfileId);
  if (!parsedId.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsedId.error.issues[0]?.message ||
            "ID profil lokasi kerja tidak valid.",
        },
        { status: 422 },
      ),
    );
  }
  const profileId = parsedId.data;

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

  const parsed = updateWorkLocationProfileSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload pembaruan profil lokasi kerja tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await updateWorkLocationProfile(
    auth.user,
    profileId,
    parsed.data,
  );
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ profileId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    couriers: ["manage"],
  });
  if ("response" in auth) return auth.response;

  const { profileId: rawProfileId } = await context.params;
  const parsedId = workLocationProfileIdParamSchema.safeParse(rawProfileId);
  if (!parsedId.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsedId.error.issues[0]?.message ||
            "ID profil lokasi kerja tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await deleteWorkLocationProfile(auth.user, parsedId.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
