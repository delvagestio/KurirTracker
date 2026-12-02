import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { getCourierComplianceDetail } from "@/services/compliance.service";
import { complianceQuerySchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ courierId: string }> },
) {
  const auth = await requireKurirPermission(request, {
    attendance: ["read-any"],
  });
  if ("response" in auth) return auth.response;

  const { courierId } = await context.params;
  const rawDate = request.nextUrl.searchParams.get("date")?.trim();
  const parsed = complianceQuerySchema.safeParse(
    rawDate ? { date: rawDate } : {},
  );
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Format tanggal penelusuran tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await getCourierComplianceDetail(
    auth.user,
    courierId,
    parsed.data.date,
  );
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
