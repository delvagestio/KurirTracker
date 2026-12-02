import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirAuth,
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import {
  getManagedCourierDetail,
  updateManagedCourierSettings,
} from "@/services/courier-settings.service";
import { updateCourierSettingsSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ courierId: string }> },
) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const { courierId } = await context.params;
  const result = await getManagedCourierDetail(auth.user, courierId);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(
    NextResponse.json({ settings: result.courier.settings }, { status: 200 }),
  );
}

async function handleSaveSettings(
  request: NextRequest,
  context: { params: Promise<{ courierId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    couriers: ["manage"],
  });
  if ("response" in auth) return auth.response;

  const { courierId } = await context.params;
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

  const parsed = updateCourierSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload pengaturan kerja kurir tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await updateManagedCourierSettings(
    auth.user,
    courierId,
    parsed.data,
  );
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(
    NextResponse.json(
      { courier: result.courier, settings: result.courier.settings },
      { status: 200 },
    ),
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ courierId: string }> },
) {
  return handleSaveSettings(request, context);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ courierId: string }> },
) {
  return handleSaveSettings(request, context);
}
