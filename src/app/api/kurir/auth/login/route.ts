import { NextRequest, NextResponse } from "next/server";
import {
  attachSessionCookie,
  enforceRateLimit,
  verifySameOriginMutation,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { getDefaultHomeRoute } from "@/lib/kurir-routes";
import { loginWithCredentials } from "@/services/auth.service";
import { loginSchema } from "@/validators/kurir";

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

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || "Data login tidak valid.",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 422 },
      ),
    );
  }

  const rateLimitError = await enforceRateLimit(request, {
    action: "auth_login",
    limit: 15,
    windowSeconds: 300,
    identifier: parsed.data.identifier,
  });
  if (rateLimitError) return rateLimitError;

  const result = await loginWithCredentials(
    parsed.data.identifier,
    parsed.data.password,
    {
      userAgent: request.headers.get("user-agent") || "unknown",
    },
  );

  if (!result) {
    return withPrivateNoStore(
      NextResponse.json(
        { error: "Username/Email atau kata sandi salah." },
        { status: 401 },
      ),
    );
  }

  const response = withPrivateNoStore(
    NextResponse.json(
      {
        user: result.user,
        expiresAt: result.expiresAt,
        redirectTo: getDefaultHomeRoute(result.user.role),
      },
      { status: 200 },
    ),
  );
  attachSessionCookie(response, result.token, result.expiresAt, request);
  return response;
}
