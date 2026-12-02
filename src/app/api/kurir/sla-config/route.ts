import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import { getSlaConfig, updateSlaConfig } from "@/services/kurir.service";
import { updateSlaConfigSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirPermission(request, { slaConfig: ["read"] });
  if ("response" in auth) return auth.response;

  const slaConfig = await getSlaConfig();
  return withPrivateNoStore(NextResponse.json({ slaConfig }, { status: 200 }));
}

export async function PATCH(request: NextRequest) {
  const auth = await requireKurirPermission(request, { slaConfig: ["update"] });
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

  const parsed = updateSlaConfigSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Konfigurasi SLA tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await updateSlaConfig(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
