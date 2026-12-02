import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import { updateManagedCourierSettings } from "@/services/courier-settings.service";
import {
  courierCheckpointSchema,
  courierWorkLocationSchema,
} from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const saveLocationPayloadSchema = z
  .object({
    workLocation: courierWorkLocationSchema.nullable().optional(),
    checkpoints: z.array(courierCheckpointSchema).max(15).optional(),
  })
  .strict()
  .refine(
    (d) => d.workLocation !== undefined || d.checkpoints !== undefined,
    {
      message: "Minimal lokasi kerja utama atau daftar checkpoint harus diisi.",
    },
  );

async function handleLocationUpdate(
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

  const parsed = saveLocationPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload lokasi kerja / radius tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await updateManagedCourierSettings(auth.user, courierId, {
    workLocation: parsed.data.workLocation,
    checkpoints: parsed.data.checkpoints,
  });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(
    NextResponse.json(
      {
        courier: result.courier,
        workLocation: result.courier.settings.workLocation,
        checkpoints: result.courier.settings.checkpoints,
      },
      { status: 200 },
    ),
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ courierId: string }> },
) {
  return handleLocationUpdate(request, context);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ courierId: string }> },
) {
  return handleLocationUpdate(request, context);
}
