import { NextRequest, NextResponse } from "next/server";
import {
  enforceRateLimit,
  verifySameOriginMutation,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { completePasswordReset } from "@/services/account.service";
import { resetPasswordSchema } from "@/validators/kurir";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const csrfError = verifySameOriginMutation(request);
  if (csrfError) return csrfError;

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

  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Payload reset kata sandi tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const rateLimitError = await enforceRateLimit(request, {
    action: "auth_reset_password",
    limit: 10,
    windowSeconds: 900,
  });
  if (rateLimitError) return rateLimitError;

  const result = await completePasswordReset(
    parsed.data.token,
    parsed.data.newPassword,
  );
  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
