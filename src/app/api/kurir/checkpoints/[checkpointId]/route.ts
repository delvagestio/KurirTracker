import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import { deleteCheckpointScan } from "@/services/checkpoint-log.service";
import { checkpointIdParamSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ checkpointId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    checkpoints: ["delete-own"],
  });
  if ("response" in auth) return auth.response;

  const { checkpointId } = await context.params;
  const parsedId = checkpointIdParamSchema.safeParse(checkpointId);
  if (!parsedId.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsedId.error.issues[0]?.message || "ID checkpoint tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await deleteCheckpointScan(auth.user, parsedId.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(
    NextResponse.json({ ok: true, ...result }, { status: 200 }),
  );
}
