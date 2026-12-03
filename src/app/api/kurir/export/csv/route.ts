import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import { exportAttendanceCsvForOwner } from "@/services/kurir.service";
import { attendanceQuerySchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    reports: ["export-csv"],
  });
  if ("response" in auth) return auth.response;

  const rawQuery: Record<string, string> = {};
  for (const key of [
    "courierId",
    "startDate",
    "endDate",
    "activity",
  ] as const) {
    const val = request.nextUrl.searchParams.get(key)?.trim();
    if (val) rawQuery[key] = val;
  }

  const parsed = attendanceQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Parameter ekspor CSV tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const clientName =
    request.nextUrl.searchParams.get("clientName")?.trim() || undefined;
  const invoiceNumber =
    request.nextUrl.searchParams.get("invoiceNumber")?.trim() || undefined;

  const result = await exportAttendanceCsvForOwner(auth.user, parsed.data, {
    clientName,
    invoiceNumber,
  });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return new NextResponse(result.csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
