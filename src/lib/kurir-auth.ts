import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken } from "@/services/auth.service";
import { hasPermissions, type Permissions } from "@/lib/permissions";
import type { SafeKurirUser, SessionRecord } from "@/types/kurir";

export const SESSION_COOKIE_NAME = "kurirtrack_token";

export type TokenSource = "bearer" | "cookie" | "query";

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function withPrivateNoStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function shouldUseSecureCookie(request?: NextRequest): boolean {
  if (process.env.KURIR_COOKIE_SECURE === "true") return true;
  if (process.env.KURIR_COOKIE_SECURE === "false") return false;
  if (request) {
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    if (forwardedProto) {
      return forwardedProto === "https";
    }
    return request.nextUrl.protocol === "https:";
  }
  return process.env.NODE_ENV === "production";
}

export function attachSessionCookie(
  response: NextResponse,
  token: string,
  expiresAt: string,
  request?: NextRequest,
): NextResponse {
  const expires = new Date(expiresAt);
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(request),
    path: "/",
    expires: Number.isNaN(expires.getTime()) ? undefined : expires,
  });
  return response;
}

export function clearSessionCookie(
  response: NextResponse,
  request?: NextRequest,
): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(request),
    path: "/",
    maxAge: 0,
  });
  return response;
}

export function extractTokenWithSource(request: NextRequest): {
  token: string | null;
  source: TokenSource | null;
} {
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const bearerToken = authHeader.slice(7).trim();
    if (bearerToken) {
      return { token: bearerToken, source: "bearer" };
    }
  }

  const cookieToken = request.cookies.get(SESSION_COOKIE_NAME)?.value?.trim();
  if (cookieToken) {
    return { token: cookieToken, source: "cookie" };
  }

  const queryToken = request.nextUrl.searchParams.get("token")?.trim();
  if (queryToken) {
    return { token: queryToken, source: "query" };
  }

  return { token: null, source: null };
}

export function extractTokenFromRequest(request: NextRequest): string | null {
  return extractTokenWithSource(request).token;
}

function getAllowedOrigins(request: NextRequest): Set<string> {
  const origins = new Set<string>();

  if (request.nextUrl?.origin && request.nextUrl.origin !== "null") {
    origins.add(request.nextUrl.origin);
  }

  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim();
  if (host) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      request.nextUrl.protocol.replace(":", "") ||
      "http";
    origins.add(`${proto}://${host}`);
    origins.add(`http://${host}`);
    origins.add(`https://${host}`);
  }

  for (const configured of [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_URL
      ? process.env.VERCEL_URL.startsWith("http")
        ? process.env.VERCEL_URL
        : `https://${process.env.VERCEL_URL}`
      : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL.startsWith("http")
        ? process.env.VERCEL_PROJECT_PRODUCTION_URL
        : `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
  ]) {
    if (!configured) continue;
    try {
      origins.add(new URL(configured).origin);
    } catch {
      // Abaikan URL env yang tidak valid
    }
  }

  return origins;
}

/**
 * Validasi Origin / Sec-Fetch-Site untuk mutasi berbasis cookie guna mencegah CSRF.
 */
export function verifySameOriginMutation(
  request: NextRequest,
): NextResponse | null {
  if (!MUTATION_METHODS.has(request.method.toUpperCase())) {
    return null;
  }

  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    const allowed = getAllowedOrigins(request);
    if (!allowed.has(origin)) {
      return withPrivateNoStore(
        NextResponse.json(
          { error: "Permintaan lintas-origin tidak diizinkan." },
          { status: 403 },
        ),
      );
    }
    return null;
  }

  const secFetchSite = request.headers
    .get("sec-fetch-site")
    ?.trim()
    .toLowerCase();
  if (
    secFetchSite &&
    secFetchSite !== "same-origin" &&
    secFetchSite !== "none"
  ) {
    return withPrivateNoStore(
      NextResponse.json(
        { error: "Permintaan lintas-situs tidak diizinkan." },
        { status: 403 },
      ),
    );
  }

  return null;
}

export type KurirAuthSuccess = {
  user: SafeKurirUser;
  session: SessionRecord;
  token: string;
  tokenSource: TokenSource;
};

export type KurirAuthResult = KurirAuthSuccess | { response: NextResponse };

/**
 * Memverifikasi sesi pengguna dari httpOnly cookie, header Authorization Bearer,
 * atau query param `?token=`. Menghapus cookie bila sesi tidak valid/kedaluwarsa.
 */
export async function requireKurirAuth(
  request: NextRequest,
): Promise<KurirAuthResult> {
  const { token, source } = extractTokenWithSource(request);

  if (source === "cookie") {
    const csrfError = verifySameOriginMutation(request);
    if (csrfError) {
      return { response: csrfError };
    }
  }

  if (!token || !source) {
    const response = withPrivateNoStore(
      NextResponse.json(
        { error: "Sesi berakhir atau belum login. Silakan masuk kembali." },
        { status: 401 },
      ),
    );
    return { response };
  }

  const verified = await verifySessionToken(token);
  if (!verified) {
    const response = withPrivateNoStore(
      NextResponse.json(
        {
          error:
            "Sesi tidak valid atau telah kedaluwarsa. Silakan masuk kembali.",
        },
        { status: 401 },
      ),
    );
    if (source === "cookie") {
      clearSessionCookie(response, request);
    }
    return { response };
  }

  return {
    user: verified.user,
    session: verified.session,
    token,
    tokenSource: source,
  };
}

/**
 * Memverifikasi autentikasi sekaligus otorisasi RBAC dari `src/lib/permissions.ts`.
 */
export async function requireKurirPermission(
  request: NextRequest,
  requiredPermissions: Permissions,
): Promise<KurirAuthResult> {
  const auth = await requireKurirAuth(request);
  if ("response" in auth) {
    return auth;
  }

  if (!hasPermissions(auth.user.role, requiredPermissions)) {
    const response = withPrivateNoStore(
      NextResponse.json(
        {
          error:
            "Akses ditolak. Peran akun Anda tidak memiliki izin untuk aksi ini.",
        },
        { status: 403 },
      ),
    );
    return { response };
  }

  return auth;
}
