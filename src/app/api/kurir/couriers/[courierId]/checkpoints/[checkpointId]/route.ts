import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import {
  getManagedCourierDetail,
  updateManagedCourierSettings,
} from "@/services/courier-settings.service";
import { courierCheckpointSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchCheckpointSchema = courierCheckpointSchema.partial().strict();

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ courierId: string; checkpointId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    couriers: ["manage"],
  });
  if ("response" in auth) return auth.response;

  const { courierId, checkpointId } = await context.params;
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

  const parsed = patchCheckpointSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload pembaruan checkpoint tidak valid.",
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
  const idx = current.findIndex((cp) => cp.id === checkpointId);
  if (idx < 0) {
    return withPrivateNoStore(
      NextResponse.json(
        { error: "Titik checkpoint tidak ditemukan." },
        { status: 404 },
      ),
    );
  }

  const next = [...current];
  next[idx] = { ...next[idx], ...parsed.data, id: checkpointId };

  const result = await updateManagedCourierSettings(auth.user, courierId, {
    checkpoints: next,
  });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(
    NextResponse.json(
      {
        checkpoint: next[idx],
        checkpoints: result.courier.settings.checkpoints,
      },
      { status: 200 },
    ),
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ courierId: string; checkpointId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    couriers: ["manage"],
  });
  if ("response" in auth) return auth.response;

  const { courierId, checkpointId } = await context.params;
  const existing = await getManagedCourierDetail(auth.user, courierId);
  if ("error" in existing) {
    return withPrivateNoStore(
      NextResponse.json({ error: existing.error }, { status: existing.status }),
    );
  }

  const current = existing.courier.settings.checkpoints;
  const next = current.filter((cp) => cp.id !== checkpointId);
  if (next.length === current.length) {
    return withPrivateNoStore(
      NextResponse.json(
        { error: "Titik checkpoint tidak ditemukan." },
        { status: 404 },
      ),
    );
  }

  const result = await updateManagedCourierSettings(auth.user, courierId, {
    checkpoints: next,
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
