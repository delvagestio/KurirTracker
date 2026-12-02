import { NextRequest, NextResponse } from "next/server";
import { requireKurirAuth, withPrivateNoStore } from "@/lib/kurir-auth";
import { changeOwnPassword } from "@/services/account.service";
import { changePasswordSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireKurirAuth(request);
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

  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload ganti kata sandi tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const result = await changeOwnPassword(
    auth.user,
    parsed.data,
    auth.session.sessionId,
  );
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
