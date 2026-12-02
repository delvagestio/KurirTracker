import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  requireKurirAuth,
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import {
  getManagedCourierDetail,
  updateManagedCourierSettings,
} from "@/services/courier-settings.service";
import { courierCheckpointSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const replaceCheckpointsSchema = z
  .object({
    checkpoints: z.array(courierCheckpointSchema).max(15),
  })
  .strict();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ courierId: string }> },
) {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) return auth.response;

  const { courierId } = await context.params;
  const detail = await getManagedCourierDetail(auth.user, courierId);
  if ("error" in detail) {
    return withPrivateNoStore(
      NextResponse.json({ error: detail.error }, { status: detail.status }),
    );
  }

  return withPrivateNoStore(
    NextResponse.json(
      {
        workLocation: detail.courier.settings.workLocation,
        checkpoints: detail.courier.settings.checkpoints,
      },
      { status: 200 },
    ),
  );
}

export async function POST(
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

  const parsed = courierCheckpointSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload checkpoint absensi tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const existing = await getManagedCourierDetail(auth.user, courierId);
  if ("error" in existing) {
    return withPrivateNoStore(
      NextResponse.json({ error: existing.error }, { status: existing.status }),
    );
  }

  const current = existing.courier.settings.checkpoints;
  if (current.length >= 15) {
    return withPrivateNoStore(
      NextResponse.json(
        { error: "Maksimal 15 titik checkpoint per kurir." },
        { status: 422 },
      ),
    );
  }

  const newCheckpoint = {
    ...parsed.data,
    id: parsed.data.id || `cp_${Date.now().toString(36)}`,
  };

  const result = await updateManagedCourierSettings(auth.user, courierId, {
    checkpoints: [...current, newCheckpoint],
  });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(
    NextResponse.json(
      {
        checkpoint: newCheckpoint,
        checkpoints: result.courier.settings.checkpoints,
      },
      { status: 201 },
    ),
  );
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

  const parsed = replaceCheckpointsSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Daftar checkpoint tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await updateManagedCourierSettings(auth.user, courierId, {
    checkpoints: parsed.data.checkpoints,
  });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(
    NextResponse.json(
      { checkpoints: result.courier.settings.checkpoints },
      { status: 200 },
    ),
  );
}
