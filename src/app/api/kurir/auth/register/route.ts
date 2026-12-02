import { NextRequest, NextResponse } from "next/server";
import {
  attachSessionCookie,
  enforceRateLimit,
  verifySameOriginMutation,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { getDefaultHomeRoute } from "@/lib/kurir-routes";
import { registerCourierAccount } from "@/services/account.service";
import { registerCourierSchema } from "@/validators/kurir";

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

  const parsed = registerCourierSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Data pendaftaran kurir tidak valid.",
        },
        { status: 422 },
      ),
    );
  }

  const rateLimitError = await enforceRateLimit(request, {
    action: "auth_register",
    limit: 8,
    windowSeconds: 900,
  });
  if (rateLimitError) return rateLimitError;

  const result = await registerCourierAccount(parsed.data, {
    userAgent: request.headers.get("user-agent") || "unknown",
  });

  if ("error" in result) {
    return withPrivateNoStore(
      NextResponse.json({ error: result.error }, { status: result.status }),
    );
  }

  const response = withPrivateNoStore(
    NextResponse.json(
      {
        user: result.user,
        expiresAt: result.expiresAt,
        redirectTo: getDefaultHomeRoute(result.user.role),
      },
      { status: 201 },
    ),
  );
  attachSessionCookie(response, result.token, result.expiresAt, request);
  return response;
}
