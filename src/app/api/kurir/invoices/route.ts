import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import {
  createInvoiceForOwner,
  listInvoicesForOwner,
} from "@/services/kurir.service";
import { createInvoiceSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    reports: ["export-csv"],
  });
  if ("response" in auth) return auth.response;

  const result = await listInvoicesForOwner(auth.user);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }
  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}

export async function POST(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    reports: ["export-csv"],
  });
  if ("response" in auth) return auth.response;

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

  const parsed = createInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Data invoice tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const result = await createInvoiceForOwner(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }
  return withPrivateNoStore(NextResponse.json(result, { status: 201 }));
}
