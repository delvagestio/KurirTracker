import "server-only";
import crypto from "node:crypto";
import { rtdbGet, rtdbSet } from "@/lib/firebase-rtdb";

interface RateLimitRecord {
  count: number;
  resetAt: number;
  updatedAt: string;
}

export interface RateLimitOptions {
  action: string;
  limit: number;
  windowSeconds: number;
  identifier?: string;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

function buildBucketKey(
  action: string,
  ip: string,
  identifier?: string,
): string {
  const raw = `${action}:${ip}:${(identifier || "").trim().toLowerCase()}`;
  const hash = crypto
    .createHash("sha256")
    .update(raw)
    .digest("hex")
    .slice(0, 32);
  const safeAction = action.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 24);
  return `${safeAction}_${hash}`;
}

/**
 * Rate limiter berbasis Firebase RTDB (`rateLimits/{bucketKey}`) agar konsisten
 * lintas instance serverless Vercel tanpa memerlukan Redis tambahan.
 */
export async function checkRateLimit(
  bucketSeed: { action: string; ip: string; identifier?: string },
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  if (process.env.KURIR_DISABLE_RATE_LIMIT === "true") {
    return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
  }

  const now = Date.now();
  const windowMs = Math.max(1, windowSeconds) * 1000;
  const bucketKey = buildBucketKey(
    bucketSeed.action,
    bucketSeed.ip,
    bucketSeed.identifier,
  );
  const nodePath = `rateLimits/${bucketKey}`;

  const existing = await rtdbGet<RateLimitRecord>(nodePath);
  if (
    !existing ||
    typeof existing.resetAt !== "number" ||
    existing.resetAt <= now
  ) {
    const nextRecord: RateLimitRecord = {
      count: 1,
      resetAt: now + windowMs,
      updatedAt: new Date(now).toISOString(),
    };
    await rtdbSet(nodePath, nextRecord);
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= limit) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((existing.resetAt - now) / 1000),
    );
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  const updatedRecord: RateLimitRecord = {
    count: existing.count + 1,
    resetAt: existing.resetAt,
    updatedAt: new Date(now).toISOString(),
  };
  await rtdbSet(nodePath, updatedRecord);

  return {
    allowed: true,
    remaining: Math.max(0, limit - updatedRecord.count),
    retryAfterSeconds: 0,
  };
}
