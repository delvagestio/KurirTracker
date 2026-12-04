import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import {
  deleteCheckpointAreaProfile,
  updateCheckpointAreaProfile,
} from "@/services/checkpoint-area-profile.service";
import {
  checkpointAreaProfileIdParamSchema,
  updateCheckpointAreaProfileSchema,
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
  const parsedId = checkpointAreaProfileIdParamSchema.safeParse(rawProfileId);
  if (!parsedId.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsedId.error.issues[0]?.message ||
            "ID profil area checkpoint tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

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

  const parsed = updateCheckpointAreaProfileSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload pembaruan profil area checkpoint tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await updateCheckpointAreaProfile(
    auth.user,
    parsedId.data,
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
  const parsedId = checkpointAreaProfileIdParamSchema.safeParse(rawProfileId);
  if (!parsedId.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsedId.error.issues[0]?.message ||
            "ID profil area checkpoint tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await deleteCheckpointAreaProfile(auth.user, parsedId.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
