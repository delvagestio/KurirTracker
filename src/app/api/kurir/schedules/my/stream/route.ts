import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  requireKurirPermission,
  withPrivateNoStore,
} from "@/lib/kurir-auth";
import { getMyScheduleOverview } from "@/services/schedule.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function computePayloadVersion(payload: unknown): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 16);
}

/**
 * Endpoint pembaruan jadwal real-time untuk kurir:
 * - Mendukung Server-Sent Events (`Accept: text/event-stream` atau `?mode=sse`)
 * - Mendukung snapshot ringan dengan validasi `ETag` (`If-None-Match` -> 304) untuk polling hemat kuota.
 */
export async function GET(request: NextRequest) {
  const auth = await requireKurirPermission(request, {
    schedules: ["read-own"],
  });
  if ("response" in auth) return auth.response;

  const wantsSse =
    request.nextUrl.searchParams.get("mode") === "sse" ||
    (request.headers.get("accept") || "").includes("text/event-stream");

  const initial = await getMyScheduleOverview(auth.user, 7);
  if ("error" in initial) {
    return withPrivateNoStore(
      NextResponse.json({ error: initial.error }, { status: initial.status }),
    );
  }

  const version = computePayloadVersion(initial);
  const syncedAt = new Date().toISOString();

  if (wantsSse) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        const payload = JSON.stringify({
          version,
          syncedAt,
          ...initial,
        });
        controller.enqueue(
          encoder.encode(`event: schedule-update\ndata: ${payload}\n\n`),
        );
        controller.close();
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
        Connection: "keep-alive",
      },
    });
  }

  const etag = `"${version}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  }

  const response = NextResponse.json(
    {
      version,
      syncedAt,
      ...initial,
    },
    { status: 200 },
  );
  response.headers.set("ETag", etag);
  return withPrivateNoStore(response);
}
