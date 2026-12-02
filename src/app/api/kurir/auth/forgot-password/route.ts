import { NextRequest, NextResponse } from "next/server";
import {
  enforceRateLimit,
  verifySameOriginMutation,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { requestPasswordReset } from "@/services/account.service";
import { forgotPasswordSchema } from "@/validators/kurir";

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

  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Identitas akun untuk reset sandi wajib diisi.",
        },
        { status: 422 },
      ),
    );
  }

  const rateLimitError = await enforceRateLimit(request, {
    action: "auth_forgot_password",
    limit: 6,
    windowSeconds: 900,
    identifier: parsed.data.identifier,
  });
  if (rateLimitError) return rateLimitError;

  const result = await requestPasswordReset(parsed.data.identifier);
  return withPrivateNoStore(NextResponse.json(result, { status: 200 }));
}
