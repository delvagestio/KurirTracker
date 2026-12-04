import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireKurirPermission, withPrivateNoStore } from "@/lib/kurir-auth";
import {
  createManagedCourier,
  listManagedCouriers,
} from "@/services/courier-settings.service";
import { createCourierSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function computeEtag(payload: unknown): string {
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 20);
  return `"crr-${hash}"`;
}

export async function GET(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    couriers: ["read-any"],
  });
  if ("response" in auth) return auth.response;

  const { searchParams } = new URL(request.url);
  const includeInactive = searchParams.get("includeInactive") !== "false";
  const search = searchParams.get("search") || undefined;

  const result = await listManagedCouriers(auth.user, {
    includeInactive,
    search,
  });
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  const etag = computeEtag(result);
  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  }
  const response = withPrivateNoStore(
    NextResponse.json(result, { status: 200 }),
  );
  response.headers.set("ETag", etag);
  return response;
}

export async function POST(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    couriers: ["manage"],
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

  const parsed = createCourierSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload pendaftaran kurir tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await createManagedCourier(auth.user, parsed.data);
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 201 }));
}
