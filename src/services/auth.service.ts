import "server-only";
import crypto from "node:crypto";
import {
  buildUserIndexEntries,
  ensureRtdbSeeded,
  hashPasswordScrypt,
  normalizeLoginKey,
  normalizeUser,
  rtdbGet,
  rtdbMultiUpdate,
  rtdbRemove,
  rtdbSet,
  verifyPasswordScrypt,
} from "@/lib/firebase-rtdb";
import type {
  AuditAction,
  AuditLogRecord,
  CredentialRecord,
  KurirUser,
  SafeKurirUser,
  SessionRecord,
  UserIndexEntry,
} from "@/types/kurir";

export { hashPasswordScrypt, verifyPasswordScrypt, normalizeLoginKey };

export const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 hari
const SESSION_LAST_SEEN_THROTTLE_MS = 60 * 1000; // 1 menit
const SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

function getConfiguredSessionTtlMs(overrideMs?: number): number {
  if (typeof overrideMs === "number" && overrideMs > 0) {
    return overrideMs;
  }
  const envSeconds = Number(process.env.KURIR_SESSION_TTL_SECONDS || "");
  if (Number.isFinite(envSeconds) && envSeconds > 0) {
    return Math.round(envSeconds * 1000);
  }
  return DEFAULT_SESSION_TTL_MS;
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  try {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    if (bufA.byteLength === 0 || bufA.byteLength !== bufB.byteLength) {
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function sanitizeUser(
  user: KurirUser | Record<string, unknown>,
  fallbackId?: string,
): SafeKurirUser {
  return normalizeUser(user as Record<string, unknown>, fallbackId);
}

export function createAuditLogEntry(
  userId: string,
  aksi: AuditAction,
  detail: Record<string, unknown> = {},
  waktu: string = new Date().toISOString(),
): AuditLogRecord {
  const id = `log_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  return {
    id,
    userId,
    aksi,
    waktu,
    detail,
  };
}

export async function writeAuditLog(
  userId: string,
  aksi: AuditAction,
  detail: Record<string, unknown> = {},
): Promise<AuditLogRecord> {
  const entry = createAuditLogEntry(userId, aksi, detail);
  await rtdbSet(`auditLog/${entry.id}`, entry);
  return entry;
}

function extractUserIdFromIndex(
  entry: UserIndexEntry | string | null,
): string | null {
  if (!entry) return null;
  if (typeof entry === "string") return entry.trim() || null;
  if (typeof entry === "object" && typeof entry.userId === "string") {
    return entry.userId.trim() || null;
  }
  return null;
}

async function resolveUserIdByIdentifier(
  identifier: string,
): Promise<string | null> {
  const loginKey = normalizeLoginKey(identifier);
  if (!loginKey) return null;

  const indexed = await rtdbGet<UserIndexEntry | string>(
    `userIndex/${loginKey}`,
  );
  if (
    indexed &&
    typeof indexed === "object" &&
    (indexed.keyType === "phone" || indexed.keyType === "employeeId")
  ) {
    return null;
  }
  const indexedUserId = extractUserIdFromIndex(indexed);
  if (indexedUserId) {
    return indexedUserId;
  }

  // Fallback kompatibilitas jika node userIndex belum terisi untuk pengguna tertentu
  // Login dibatasi hanya menggunakan email atau username.
  const usersMap =
    (await rtdbGet<Record<string, Record<string, unknown>>>("users")) || {};
  for (const [uid, rawUser] of Object.entries(usersMap)) {
    if (!rawUser || typeof rawUser !== "object") continue;
    const normalized = normalizeUser(rawUser, uid);
    const candidates = [normalized.email, normalized.username || ""];
    if (candidates.some((c) => c && normalizeLoginKey(c) === loginKey)) {
      const backfillEntries = buildUserIndexEntries(normalized);
      const updates: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(backfillEntries)) {
        updates[`userIndex/${k}`] = v;
      }
      if (Object.keys(updates).length > 0) {
        await rtdbMultiUpdate(updates);
      }
      return normalized.id;
    }
  }

  return null;
}

export interface LoginResult {
  token: string;
  sessionId: string;
  expiresAt: string;
  user: SafeKurirUser;
}

/**
 * Alur login sesuai PRD Bagian 4:
 * normalkan kunci -> cari `userIndex` -> verifikasi hash scrypt di `credentials`
 * -> buat sesi di `sessions/{sessionId}` (hanya `tokenHash` SHA-256) -> catat `auditLog`.
 */
export async function loginWithCredentials(
  identifier: string,
  password: string,
  meta?: { userAgent?: string; ttlMs?: number },
): Promise<LoginResult | null> {
  await ensureRtdbSeeded();

  const userId = await resolveUserIdByIdentifier(identifier);
  if (!userId) {
    return null;
  }

  const [rawUser, credential] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${userId}`),
    rtdbGet<CredentialRecord>(`credentials/${userId}`),
  ]);

  if (!rawUser || !credential) {
    return null;
  }

  const user = normalizeUser(rawUser, userId);
  const loginKey = normalizeLoginKey(identifier);
  const allowedKeys = [user.email, user.username || ""]
    .filter(Boolean)
    .map((val) => normalizeLoginKey(val));
  if (!allowedKeys.includes(loginKey)) {
    return null;
  }
  if (!user.statusAktif) {
    return null;
  }

  const passwordValid = verifyPasswordScrypt(password, credential);
  if (!passwordValid) {
    return null;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const ttlMs = getConfiguredSessionTtlMs(meta?.ttlMs);
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  const sessionId = `ses_${crypto.randomBytes(8).toString("hex")}`;
  const tokenSecret = crypto.randomBytes(24).toString("hex");
  const rawToken = `${sessionId}.${tokenSecret}`;
  const tokenHash = hashSessionToken(rawToken);
  const userAgent = (meta?.userAgent || "unknown").slice(0, 200);

  const session: SessionRecord = {
    sessionId,
    userId: user.id,
    peran: user.role,
    tokenHash,
    dibuatPada: nowIso,
    kedaluwarsaPada: expiresAt,
    lastSeenAt: nowIso,
    userAgent,
  };

  const auditEntry = createAuditLogEntry(
    user.id,
    "login",
    {
      sessionId,
      peran: user.role,
      identifierType: identifier.includes("@") ? "email" : "phone_or_id",
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`sessions/${sessionId}`]: session,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return {
    token: rawToken,
    sessionId,
    expiresAt,
    user,
  };
}

async function findSessionByRawToken(
  rawToken: string,
): Promise<SessionRecord | null> {
  const tokenHash = hashSessionToken(rawToken);

  if (rawToken.includes(".")) {
    const candidateId = rawToken.split(".")[0];
    if (SESSION_ID_REGEX.test(candidateId)) {
      const direct = await rtdbGet<SessionRecord>(`sessions/${candidateId}`);
      if (direct && timingSafeHexEqual(direct.tokenHash, tokenHash)) {
        return { ...direct, sessionId: direct.sessionId || candidateId };
      }
      return null;
    }
  }

  // Fallback pencarian by tokenHash jika format token tanpa prefix sessionId
  const allSessions =
    (await rtdbGet<Record<string, SessionRecord>>("sessions")) || {};
  for (const [key, sess] of Object.entries(allSessions)) {
    if (!sess || typeof sess !== "object") continue;
    if (sess.tokenHash && timingSafeHexEqual(sess.tokenHash, tokenHash)) {
      return { ...sess, sessionId: sess.sessionId || key };
    }
  }
  return null;
}

export interface VerifiedSession {
  user: SafeKurirUser;
  session: SessionRecord;
}

/**
 * Verifikasi token sesi: cocokkan SHA-256 `tokenHash`, periksa `kedaluwarsaPada`
 * (hapus otomatis jika kedaluwarsa), dan ambil peran/status aktif terbaru dari `users/{userId}`.
 */
export async function verifySessionToken(
  rawToken: string,
  options?: { touchLastSeen?: boolean },
): Promise<VerifiedSession | null> {
  if (!rawToken || typeof rawToken !== "string") {
    return null;
  }
  await ensureRtdbSeeded();

  const session = await findSessionByRawToken(rawToken);
  if (!session?.userId) {
    return null;
  }

  const expiresMs = new Date(session.kedaluwarsaPada).getTime();
  if (Number.isNaN(expiresMs) || expiresMs <= Date.now()) {
    await rtdbRemove(`sessions/${session.sessionId}`);
    return null;
  }

  const rawUser = await rtdbGet<Record<string, unknown>>(
    `users/${session.userId}`,
  );
  if (!rawUser) {
    await rtdbRemove(`sessions/${session.sessionId}`);
    return null;
  }

  const user = normalizeUser(rawUser, session.userId);
  if (!user.statusAktif) {
    await rtdbRemove(`sessions/${session.sessionId}`);
    return null;
  }

  const shouldTouch = options?.touchLastSeen !== false;
  if (shouldTouch) {
    const lastSeenMs = new Date(session.lastSeenAt || 0).getTime();
    if (
      Number.isNaN(lastSeenMs) ||
      Date.now() - lastSeenMs >= SESSION_LAST_SEEN_THROTTLE_MS
    ) {
      const nowIso = new Date().toISOString();
      session.lastSeenAt = nowIso;
      session.peran = user.role;
      await rtdbMultiUpdate({
        [`sessions/${session.sessionId}/lastSeenAt`]: nowIso,
        [`sessions/${session.sessionId}/peran`]: user.role,
      });
    }
  }

  return { user, session };
}

/**
 * Mengakhiri sesi: menghapus node `sessions/{sessionId}` dari RTDB dan mencatat `auditLog`.
 */
export async function logoutSession(
  rawToken: string | null | undefined,
): Promise<{ ok: true; revoked: boolean }> {
  if (!rawToken || typeof rawToken !== "string") {
    return { ok: true, revoked: false };
  }
  await ensureRtdbSeeded();

  const session = await findSessionByRawToken(rawToken);
  if (!session) {
    return { ok: true, revoked: false };
  }

  const nowIso = new Date().toISOString();
  const auditEntry = createAuditLogEntry(
    session.userId,
    "logout",
    { sessionId: session.sessionId },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`sessions/${session.sessionId}`]: null,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { ok: true, revoked: true };
}
