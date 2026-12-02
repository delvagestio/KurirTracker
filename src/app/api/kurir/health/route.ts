import { NextResponse } from "next/server";
import { withPrivateNoStore } from "@/lib/kurir-auth";
import { getHealthStatus } from "@/services/kurir.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const health = await getHealthStatus();
    return withPrivateNoStore(NextResponse.json(health, { status: 200 }));
  } catch (error) {
    return withPrivateNoStore(
      NextResponse.json(
        {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Gagal terhubung ke Firebase Realtime Database.",
        },
        { status: 503 },
      ),
    );
  }
}
