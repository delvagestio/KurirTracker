import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirAuth,
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import {
  deleteManagedCourier,
  getManagedCourierDetail,
  updateManagedCourierProfile,
  updateManagedCourierSettings,
  updateManagedCourierStatus,
} from "@/services/courier-settings.service";
import {
  updateCourierSettingsSchema,
  updateManagedCourierProfileSchema,
} from "@/validators/kurir";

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

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function PATCH(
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
            "Payload pengaturan kurir tidak valid.",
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

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function PUT(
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

  const parsed = updateManagedCourierProfileSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload pembaruan akun kurir tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await updateManagedCourierProfile(
    auth.user,
    courierId,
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
  context: { params: Promise<{ courierId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    couriers: ["manage"],
  });
  if ("response" in auth) return auth.response;

  const { courierId } = await context.params;
  const isPermanent = request.nextUrl.searchParams.get("permanent") === "true";

  const result = isPermanent
    ? await deleteManagedCourier(auth.user, courierId)
    : await updateManagedCourierStatus(auth.user, courierId, {
        active: false,
        reason: "Dinonaktifkan oleh Owner.",
      });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
