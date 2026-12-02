import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Database } from "firebase-admin/database";
import type {
  ActiveShiftRecord,
  AttendanceRecord,
  CredentialRecord,
  DailySummaryRecord,
  DailyUserSummaryRecord,
  KurirUser,
  RtdbSchema,
  SlaConfig,
  SlaStatus,
  UserIndexEntry,
  UserRole,
} from "@/types/kurir";

export const APP_TIMEZONE = "Asia/Jakarta";
export const SCRYPT_KEY_LENGTH = 64;
export const SCRYPT_OPTIONS: crypto.ScryptOptions = { N: 16384, r: 8, p: 1 };

export const RTDB_ROOT_NODES = [
  "users",
  "userIndex",
  "credentials",
  "sessions",
  "attendance",
  "activeShifts",
  "slaConfig",
  "dailySummary",
  "shiftSchedules",
  "scheduleIndex",
  "leaveRequests",
  "leaveIndex",
  "courierSettings",
  "passwordResets",
  "auditLog",
] as const;

export const DEFAULT_SLA_CONFIG: SlaConfig = {
  clockInDeadline: "08:00",
  targetMasuk: "08:00",
  targetKeluar: "17:00",
  lateToleranceMinutes: 15,
  toleransiMenit: 15,
  targetShiftHours: 8,
  ambangKepatuhan: 90,
  dailyRate: 150000,
  onTimeIncentive: 25000,
};

export type StorageMode =
  "firebase-rtdb" | "firebase-rtdb-emulator" | "local-rtdb-json";

let cachedAdminDb: { url: string; promise: Promise<Database | null> } | null =
  null;

export function resetRtdbClientCache(): void {
  cachedAdminDb = null;
}

function getConfiguredFirebaseUrl(): string {
  return (
    process.env.FIREBASE_DATABASE_URL ||
    process.env.FIREBASE_RTDB_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
}

function getConfiguredEmulatorHost(): string {
  return (process.env.FIREBASE_DATABASE_EMULATOR_HOST || "")
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
}

function getEmulatorNamespace(): string {
  return (
    process.env.FIREBASE_EMULATOR_NAMESPACE ||
    process.env.GCLOUD_PROJECT ||
    process.env.FIREBASE_PROJECT_ID ||
    "kurirtracker-default-rtdb"
  ).trim();
}

export function getLocalRtdbPath(): string {
  if (process.env.KURIR_LOCAL_RTDB_PATH?.trim()) {
    return path.resolve(process.env.KURIR_LOCAL_RTDB_PATH.trim());
  }
  return path.join(process.cwd(), ".data", "rtdb-local.json");
}

export function getStorageMode(): StorageMode {
  const explicitMode = (process.env.KURIR_STORAGE_MODE || "")
    .trim()
    .toLowerCase();
  if (explicitMode === "local" || explicitMode === "local-rtdb-json") {
    return "local-rtdb-json";
  }
  if (
    explicitMode === "emulator" ||
    explicitMode === "firebase-rtdb-emulator"
  ) {
    return getConfiguredEmulatorHost()
      ? "firebase-rtdb-emulator"
      : "local-rtdb-json";
  }
  if (explicitMode === "firebase" || explicitMode === "firebase-rtdb") {
    return getConfiguredFirebaseUrl() ? "firebase-rtdb" : "local-rtdb-json";
  }

  if (process.env.KURIR_LOCAL_RTDB_PATH?.trim()) {
    return "local-rtdb-json";
  }
  if (getConfiguredEmulatorHost()) {
    return "firebase-rtdb-emulator";
  }
  if (getConfiguredFirebaseUrl()) {
    return "firebase-rtdb";
  }
  return "local-rtdb-json";
}

/**
 * Normalisasi kunci login (email, noHp, idKaryawan) agar deterministik
 * sekaligus aman dari karakter terlarang key Firebase RTDB (`.#$[]/`).
 */
export function normalizeLoginKey(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const compact = trimmed.includes("@")
    ? trimmed.replace(/\s+/g, "")
    : trimmed.replace(/[\s-]+/g, "");

  return compact
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/~/g, "~7e")
    .replace(/\./g, "~2e")
    .replace(/#/g, "~23")
    .replace(/\$/g, "~24")
    .replace(/\[/g, "~5b")
    .replace(/\]/g, "~5d")
    .replace(/\//g, "~2f");
}

/**
 * Hash kata sandi menggunakan `node:crypto` scrypt + salt acak.
 */
export function hashPasswordScrypt(
  password: string,
  existingSalt?: string,
): { passwordHash: string; salt: string; algoritma: "scrypt" } {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(
    password,
    salt,
    SCRYPT_KEY_LENGTH,
    SCRYPT_OPTIONS,
  );
  return {
    passwordHash: derived.toString("hex"),
    salt,
    algoritma: "scrypt",
  };
}

/**
 * Verifikasi kata sandi terhadap record kredensial scrypt secara constant-time.
 */
export function verifyPasswordScrypt(
  password: string,
  credential: Pick<CredentialRecord, "passwordHash" | "salt" | "algoritma">,
): boolean {
  if (!password || !credential?.passwordHash || !credential?.salt) {
    return false;
  }
  if (credential.algoritma && credential.algoritma !== "scrypt") {
    return false;
  }
  try {
    const derived = crypto.scryptSync(
      password,
      credential.salt,
      SCRYPT_KEY_LENGTH,
      SCRYPT_OPTIONS,
    );
    const stored = Buffer.from(credential.passwordHash, "hex");
    if (derived.byteLength !== stored.byteLength) {
      return false;
    }
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export function formatDateYmd(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value || "1970";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";
  return `${year}-${month}-${day}`;
}

function getTimeMinutesInWib(isoOrDate: string | Date): number {
  const dt = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(dt);
  const hour = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value || 0);
  return hour * 60 + minute;
}

export function normalizeSlaConfig(raw?: Partial<SlaConfig> | null): SlaConfig {
  const deadline =
    raw?.clockInDeadline ||
    raw?.targetMasuk ||
    DEFAULT_SLA_CONFIG.clockInDeadline;
  const tolerance =
    typeof raw?.lateToleranceMinutes === "number"
      ? raw.lateToleranceMinutes
      : typeof raw?.toleransiMenit === "number"
        ? raw.toleransiMenit
        : DEFAULT_SLA_CONFIG.lateToleranceMinutes;

  return {
    clockInDeadline: deadline,
    targetMasuk: deadline,
    targetKeluar: raw?.targetKeluar || DEFAULT_SLA_CONFIG.targetKeluar,
    lateToleranceMinutes: tolerance,
    toleransiMenit: tolerance,
    targetShiftHours:
      typeof raw?.targetShiftHours === "number"
        ? raw.targetShiftHours
        : DEFAULT_SLA_CONFIG.targetShiftHours,
    ambangKepatuhan:
      typeof raw?.ambangKepatuhan === "number"
        ? raw.ambangKepatuhan
        : DEFAULT_SLA_CONFIG.ambangKepatuhan,
    dailyRate:
      typeof raw?.dailyRate === "number"
        ? raw.dailyRate
        : DEFAULT_SLA_CONFIG.dailyRate,
    onTimeIncentive:
      typeof raw?.onTimeIncentive === "number"
        ? raw.onTimeIncentive
        : DEFAULT_SLA_CONFIG.onTimeIncentive,
    ...(raw?.diperbaruiPada ? { diperbaruiPada: raw.diperbaruiPada } : {}),
    ...(raw?.diperbaruiOleh ? { diperbaruiOleh: raw.diperbaruiOleh } : {}),
  };
}

export function normalizeUser(
  raw: Record<string, unknown>,
  fallbackId?: string,
): KurirUser {
  const id = String(raw.id || fallbackId || "");
  const role: UserRole =
    raw.role === "owner" || raw.peran === "owner" ? "owner" : "kurir";
  const name = String(raw.name || raw.nama || "Pengguna");
  const email = String(raw.email || "");
  const phone = String(raw.phone || raw.noHp || "");
  const employeeId = String(raw.employeeId || raw.idKaryawan || id);
  const dailyRate =
    typeof raw.dailyRate === "number"
      ? raw.dailyRate
      : role === "owner"
        ? 0
        : DEFAULT_SLA_CONFIG.dailyRate;
  const tarifPerJam =
    typeof raw.tarifPerJam === "number"
      ? raw.tarifPerJam
      : role === "owner"
        ? 0
        : Math.round(dailyRate / DEFAULT_SLA_CONFIG.targetShiftHours);
  const statusStr = String(raw.status || "Aktif");
  const statusAktif =
    typeof raw.statusAktif === "boolean"
      ? raw.statusAktif
      : statusStr.toLowerCase() !== "nonaktif";
  const nowIso = new Date().toISOString();

  return {
    id,
    employeeId,
    name,
    email,
    phone,
    role,
    position: String(raw.position || (role === "owner" ? "Owner" : "Kurir")),
    area: String(raw.area || "-"),
    joinDate: String(raw.joinDate || formatDateYmd()),
    status: statusStr,
    vehicle: String(raw.vehicle || "-"),
    avatarUrl: String(raw.avatarUrl || ""),
    tarifPerJam,
    dailyRate,
    statusAktif,
    createdAt: String(raw.createdAt || nowIso),
    updatedAt: String(raw.updatedAt || nowIso),
    username: typeof raw.username === "string" ? raw.username : null,
    address: typeof raw.address === "string" ? raw.address : null,
    birthDate: typeof raw.birthDate === "string" ? raw.birthDate : null,
    emergencyContact:
      raw.emergencyContact &&
      typeof raw.emergencyContact === "object" &&
      typeof (raw.emergencyContact as { name?: unknown }).name === "string" &&
      typeof (raw.emergencyContact as { phone?: unknown }).phone === "string"
        ? {
            name: String((raw.emergencyContact as { name: string }).name),
            phone: String((raw.emergencyContact as { phone: string }).phone),
          }
        : null,
    mustChangePassword: Boolean(raw.mustChangePassword),
    deactivatedAt:
      typeof raw.deactivatedAt === "string" ? raw.deactivatedAt : null,
    profileCompletedAt:
      typeof raw.profileCompletedAt === "string"
        ? raw.profileCompletedAt
        : null,
    nama: name,
    noHp: phone,
    idKaryawan: employeeId,
    peran: role,
  };
}

export function computeSlaFromClockIn(
  clockInIso: string,
  slaConfig: SlaConfig,
): { slaStatus: SlaStatus; lateMinutes: number } {
  const normalized = normalizeSlaConfig(slaConfig);
  const [hStr, mStr] = normalized.clockInDeadline.split(":");
  const deadlineMinutes =
    Number(hStr || 8) * 60 +
    Number(mStr || 0) +
    normalized.lateToleranceMinutes;
  const actualMinutes = getTimeMinutesInWib(clockInIso);
  const diff = actualMinutes - deadlineMinutes;
  if (diff > 0) {
    return { slaStatus: "late", lateMinutes: diff };
  }
  return { slaStatus: "on_time", lateMinutes: 0 };
}

export function computeShiftMinutes(
  clockInAt: string,
  clockOutAt: string | null,
): number {
  if (!clockInAt || !clockOutAt) return 0;
  const diffMs = new Date(clockOutAt).getTime() - new Date(clockInAt).getTime();
  if (Number.isNaN(diffMs) || diffMs <= 0) return 0;
  return Math.round(diffMs / 60000);
}

export function buildDailySummary(
  date: string,
  records: AttendanceRecord[],
): DailySummaryRecord {
  let activeCount = 0;
  let completedCount = 0;
  let onTimeCount = 0;
  let lateCount = 0;
  let totalHours = 0;

  for (const r of records) {
    if (r.clockOutAt) {
      completedCount += 1;
      const diffMs =
        new Date(r.clockOutAt).getTime() - new Date(r.clockInAt).getTime();
      if (!Number.isNaN(diffMs) && diffMs > 0) {
        totalHours += diffMs / 3600000;
      }
    } else {
      activeCount += 1;
    }
    if (r.slaStatus === "late") {
      lateCount += 1;
    } else {
      onTimeCount += 1;
    }
  }

  const total = onTimeCount + lateCount;
  const slaRate = total > 0 ? Math.round((onTimeCount / total) * 100) : 100;

  return {
    date,
    activeCount,
    completedCount,
    onTimeCount,
    lateCount,
    totalHours: Number(totalHours.toFixed(2)),
    slaRate,
    updatedAt: new Date().toISOString(),
  };
}

export function buildDailyUserSummary(
  date: string,
  userId: string,
  userRecords: AttendanceRecord[],
  slaConfig: SlaConfig,
): DailyUserSummaryRecord {
  const normalizedSla = normalizeSlaConfig(slaConfig);
  let totalMenit = 0;
  let terlambat = 0;
  let biayaEstimasi = 0;

  for (const r of userRecords) {
    totalMenit += computeShiftMinutes(r.clockInAt, r.clockOutAt);
    if (r.slaStatus === "late") {
      terlambat += 1;
    }
    const baseRate =
      typeof r.dailyRate === "number" && r.dailyRate > 0
        ? r.dailyRate
        : normalizedSla.dailyRate;
    const incentive =
      r.slaStatus === "on_time" ? normalizedSla.onTimeIncentive : 0;
    biayaEstimasi += baseRate + incentive;
  }

  const jumlahShift = userRecords.length;
  const onTime = jumlahShift - terlambat;
  const kepatuhan =
    jumlahShift > 0 ? Math.round((onTime / jumlahShift) * 100) : 100;

  return {
    userId,
    date,
    jumlahShift,
    totalMenit,
    terlambat,
    kepatuhan,
    biayaEstimasi,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeAttendanceRecord(
  raw: Record<string, unknown>,
  usersMap?: Record<string, KurirUser>,
  slaConfig?: SlaConfig,
): AttendanceRecord {
  const userId = String(raw.userId || "");
  const courier = usersMap?.[userId];
  const cfg = normalizeSlaConfig(slaConfig);
  const date = String(raw.date || raw.tanggal || formatDateYmd());
  const clockInAt = String(
    raw.clockInAt || raw.waktu || new Date().toISOString(),
  );
  const clockOutAt = raw.clockOutAt ? String(raw.clockOutAt) : null;
  const clockInLat = Number(
    raw.clockInLat ?? (raw.koordinat as { lat?: number } | undefined)?.lat ?? 0,
  );
  const clockInLng = Number(
    raw.clockInLng ?? (raw.koordinat as { lng?: number } | undefined)?.lng ?? 0,
  );
  const clockInAccuracy = Number(
    raw.clockInAccuracy ??
      (raw.koordinat as { akurasi?: number } | undefined)?.akurasi ??
      10,
  );
  const clockOutLat = raw.clockOutLat != null ? Number(raw.clockOutLat) : null;
  const clockOutLng = raw.clockOutLng != null ? Number(raw.clockOutLng) : null;
  const clockOutAccuracy =
    raw.clockOutAccuracy != null ? Number(raw.clockOutAccuracy) : null;
  const slaStatus: SlaStatus =
    raw.slaStatus === "late" || raw.statusSla === "late" ? "late" : "on_time";
  const dailyRate =
    typeof raw.dailyRate === "number" && raw.dailyRate > 0
      ? raw.dailyRate
      : courier?.dailyRate || cfg.dailyRate;
  const hourlyRate =
    typeof raw.hourlyRate === "number" && raw.hourlyRate > 0
      ? raw.hourlyRate
      : courier?.tarifPerJam || Math.round(dailyRate / cfg.targetShiftHours);
  const id = String(raw.id || `att-${date}-${userId}`);
  const clockInPhoto = String(raw.clockInPhoto || raw.fotoVerifikasi || "");
  const clockOutPhoto = raw.clockOutPhoto ? String(raw.clockOutPhoto) : null;

  return {
    id,
    userId,
    date,
    clockInAt,
    clockInLat,
    clockInLng,
    clockInAccuracy,
    clockInAddress: String(
      raw.clockInAddress ||
        `${clockInLat.toFixed(5)}, ${clockInLng.toFixed(5)}`,
    ),
    clockInPhoto,
    clockOutAt,
    clockOutLat,
    clockOutLng,
    clockOutAccuracy,
    clockOutAddress: raw.clockOutAddress ? String(raw.clockOutAddress) : null,
    clockOutPhoto,
    slaStatus,
    lateMinutes: Number(raw.lateMinutes ?? 0),
    tanggal: date,
    waktu: String(raw.waktu || clockOutAt || clockInAt),
    tipe: clockOutAt ? "clock_out" : "clock_in",
    shiftId: String(raw.shiftId || `shift-${date}-${userId}`),
    fotoVerifikasi: String(raw.fotoVerifikasi || clockOutPhoto || clockInPhoto),
    koordinat: {
      lat: clockOutLat ?? clockInLat,
      lng: clockOutLng ?? clockInLng,
      akurasi: clockOutAccuracy ?? clockInAccuracy,
    },
    statusSla: slaStatus,
    courierName: String(raw.courierName || courier?.name || "Unknown"),
    employeeId: String(raw.employeeId || courier?.employeeId || "-"),
    hourlyRate,
    dailyRate,
    checkpointId: raw.checkpointId ? String(raw.checkpointId) : null,
    checkpointName: raw.checkpointName ? String(raw.checkpointName) : null,
    clockInDistanceMeters:
      raw.clockInDistanceMeters != null && Number.isFinite(Number(raw.clockInDistanceMeters))
        ? Number(raw.clockInDistanceMeters)
        : null,
    clockOutDistanceMeters:
      raw.clockOutDistanceMeters != null && Number.isFinite(Number(raw.clockOutDistanceMeters))
        ? Number(raw.clockOutDistanceMeters)
        : null,
    checkpointRadiusMeters:
      raw.checkpointRadiusMeters != null && Number.isFinite(Number(raw.checkpointRadiusMeters))
        ? Number(raw.checkpointRadiusMeters)
        : null,
    locationStatus:
      raw.locationStatus === "valid" ||
      raw.locationStatus === "outside_radius" ||
      raw.locationStatus === "location_unavailable" ||
      raw.locationStatus === "unconfigured"
        ? raw.locationStatus
        : undefined,
    clockOutCheckpointId: raw.clockOutCheckpointId
      ? String(raw.clockOutCheckpointId)
      : null,
    clockOutCheckpointName: raw.clockOutCheckpointName
      ? String(raw.clockOutCheckpointName)
      : null,
    clockOutCheckpointRadiusMeters:
      raw.clockOutCheckpointRadiusMeters != null &&
      Number.isFinite(Number(raw.clockOutCheckpointRadiusMeters))
        ? Number(raw.clockOutCheckpointRadiusMeters)
        : null,
    clockOutLocationStatus:
      raw.clockOutLocationStatus === "valid" ||
      raw.clockOutLocationStatus === "outside_radius" ||
      raw.clockOutLocationStatus === "location_unavailable" ||
      raw.clockOutLocationStatus === "unconfigured"
        ? raw.clockOutLocationStatus
        : null,
    locationNote: raw.locationNote ? String(raw.locationNote) : null,
    matchedScheduleId: raw.matchedScheduleId
      ? String(raw.matchedScheduleId)
      : null,
    isUnscheduled:
      typeof raw.isUnscheduled === "boolean" ? raw.isUnscheduled : undefined,
  };
}

/**
 * Membaca node `attendance` baik bentuk PRD v2 flat (`attendance/{attendanceId}`)
 * maupun bentuk legacy bertingkat (`attendance/{YYYY-MM-DD}/{recordId}`).
 */
export function flattenAttendanceRecords(
  raw: RtdbSchema["attendance"] | Record<string, unknown> | null | undefined,
  usersMap?: Record<string, KurirUser>,
  slaConfig?: SlaConfig,
): AttendanceRecord[] {
  if (!raw || typeof raw !== "object") return [];
  const dedup = new Map<string, AttendanceRecord>();

  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    const obj = value as Record<string, unknown>;
    if (typeof obj.userId === "string" && typeof obj.clockInAt === "string") {
      const normalized = normalizeAttendanceRecord(
        { id: key, ...obj },
        usersMap,
        slaConfig,
      );
      dedup.set(normalized.id, normalized);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
      for (const [nestedId, nestedVal] of Object.entries(obj)) {
        if (!nestedVal || typeof nestedVal !== "object") continue;
        const recObj = nestedVal as Record<string, unknown>;
        if (typeof recObj.userId !== "string") continue;
        const normalized = normalizeAttendanceRecord(
          { id: nestedId, date: key, ...recObj },
          usersMap,
          slaConfig,
        );
        if (!dedup.has(normalized.id)) {
          dedup.set(normalized.id, normalized);
        }
      }
    }
  }

  return Array.from(dedup.values());
}

function normalizeActiveShift(
  raw: Record<string, unknown>,
  fallbackDate: string,
  fallbackUserId: string,
): ActiveShiftRecord {
  const userId = String(raw.userId || fallbackUserId);
  const date = String(raw.date || fallbackDate);
  const statusVal = raw.status;
  const status: ActiveShiftRecord["status"] =
    statusVal === "working" || statusVal === "completed" ? statusVal : "idle";
  const slaStatus: SlaStatus | null =
    raw.slaStatus === "on_time" || raw.statusSla === "on_time"
      ? "on_time"
      : raw.slaStatus === "late" || raw.statusSla === "late"
        ? "late"
        : null;
  const clockInAt = raw.clockInAt ? String(raw.clockInAt) : null;
  const clockOutAt = raw.clockOutAt ? String(raw.clockOutAt) : null;
  const recordId = raw.recordId ? String(raw.recordId) : null;

  return {
    shiftId: String(raw.shiftId || `shift-${date}-${userId}`),
    userId,
    status,
    recordId,
    date,
    clockInAt,
    clockOutAt,
    attendanceMasukId: raw.attendanceMasukId
      ? String(raw.attendanceMasukId)
      : recordId,
    attendanceKeluarId: raw.attendanceKeluarId
      ? String(raw.attendanceKeluarId)
      : clockOutAt
        ? recordId
        : null,
    totalMenit:
      typeof raw.totalMenit === "number"
        ? raw.totalMenit
        : clockInAt && clockOutAt
          ? computeShiftMinutes(clockInAt, clockOutAt)
          : 0,
    statusSla: slaStatus,
    slaStatus,
    lastLat: raw.lastLat != null ? Number(raw.lastLat) : null,
    lastLng: raw.lastLng != null ? Number(raw.lastLng) : null,
    lastAddress: raw.lastAddress ? String(raw.lastAddress) : null,
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
  };
}

/**
 * Membaca `activeShifts` baik struktur PRD v2 (`activeShifts/{tanggal}/{userId}`)
 * maupun fallback legacy (`activeShifts/{userId}`).
 */
export function resolveActiveShiftsByUser(
  raw: RtdbSchema["activeShifts"] | Record<string, unknown> | null | undefined,
  targetDate: string = formatDateYmd(),
): Record<string, ActiveShiftRecord> {
  if (!raw || typeof raw !== "object") return {};
  const result: Record<string, ActiveShiftRecord> = {};

  // Pertama muat entri legacy (`activeShifts/{userId}`)
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    const obj = value as Record<string, unknown>;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof obj.status === "string") {
      result[key] = normalizeActiveShift(obj, targetDate, key);
    }
  }

  // Kemudian muat entri PRD v2 (`activeShifts/{tanggal}/{userId}`) urut kronologis agar terbaru menimpa lama
  const dateKeys = Object.keys(raw)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
    .sort();

  for (const dateKey of dateKeys) {
    const byUser = raw[dateKey];
    if (!byUser || typeof byUser !== "object") continue;
    for (const [uid, shiftVal] of Object.entries(
      byUser as Record<string, unknown>,
    )) {
      if (!shiftVal || typeof shiftVal !== "object") continue;
      const normalized = normalizeActiveShift(
        shiftVal as Record<string, unknown>,
        dateKey,
        uid,
      );
      // Prioritaskan tanggal target atau entri terbaru
      if (
        !result[uid] ||
        dateKey >= result[uid].date ||
        dateKey === targetDate
      ) {
        result[uid] = normalized;
      }
    }
  }

  return result;
}

export function buildUserIndexEntries(
  user: Pick<KurirUser, "id" | "email" | "phone" | "employeeId">,
  updatedAt: string = new Date().toISOString(),
): Record<string, UserIndexEntry> {
  const entries: Record<string, UserIndexEntry> = {};
  const keys: Array<{ raw: string; keyType: UserIndexEntry["keyType"] }> = [
    { raw: user.email, keyType: "email" },
    { raw: user.phone, keyType: "phone" },
    { raw: user.employeeId, keyType: "employeeId" },
  ];
  for (const item of keys) {
    if (!item.raw) continue;
    const normalizedKey = normalizeLoginKey(item.raw);
    if (normalizedKey) {
      entries[normalizedKey] = {
        userId: user.id,
        keyType: item.keyType,
        updatedAt,
      };
    }
  }
  return entries;
}

function makeAvatarSvg(initials: string, bgHex: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" fill="${bgHex}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-size="56" font-weight="700">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function makeSelfieBadgeSvg(
  name: string,
  label: string,
  timeStr: string,
  bgHex: string,
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240"><rect width="320" height="240" fill="#0F172A"/><circle cx="160" cy="86" r="36" fill="${bgHex}"/><path d="M96 196c0-35 29-60 64-60s64 25 64 60" fill="${bgHex}" opacity="0.85"/><rect x="12" y="12" width="110" height="26" rx="6" fill="${bgHex}"/><text x="22" y="29" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-size="12" font-weight="700">${label}</text><rect x="12" y="200" width="296" height="28" rx="6" fill="#1E293B"/><text x="22" y="218" fill="#F8FAFC" font-family="monospace" font-size="11">${name} • ${timeStr}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function buildSeedRtdb(): RtdbSchema {
  const now = new Date();
  const nowIso = now.toISOString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const todayStr = formatDateYmd(now);
  const yesterdayStr = formatDateYmd(yesterday);

  const slaConfig: SlaConfig = {
    ...DEFAULT_SLA_CONFIG,
    diperbaruiPada: nowIso,
    diperbaruiOleh: "system",
  };

  const defaultDemoPassword = process.env.KURIR_DEMO_PASSWORD || "password123";

  const userList: KurirUser[] = [
    {
      id: "usr-kurir-1",
      employeeId: "KTR-2048",
      name: "Budi Santoso",
      email: "budi.santoso@kurirtrack.id",
      phone: "081234567890",
      role: "kurir",
      position: "Kurir Express - Zona Jaksel",
      area: "Jakarta Selatan (Hub Ampera)",
      joinDate: "2025-01-12",
      status: "Aktif",
      vehicle: "Motor - B 4821 SXT",
      avatarUrl: makeAvatarSvg("BS", "#0F766E"),
      tarifPerJam: 18750,
      dailyRate: 150000,
      statusAktif: true,
      createdAt: "2025-01-12T01:00:00.000Z",
      updatedAt: nowIso,
      nama: "Budi Santoso",
      noHp: "081234567890",
      idKaryawan: "KTR-2048",
      peran: "kurir",
    },
    {
      id: "usr-kurir-2",
      employeeId: "KTR-2052",
      name: "Rian Pratama",
      email: "rian.pratama@kurirtrack.id",
      phone: "081298765432",
      role: "kurir",
      position: "Kurir Sameday - Zona Tebet",
      area: "Jakarta Selatan (Hub Tebet)",
      joinDate: "2025-03-04",
      status: "Aktif",
      vehicle: "Motor - B 3910 KLM",
      avatarUrl: makeAvatarSvg("RP", "#0369A1"),
      tarifPerJam: 18750,
      dailyRate: 150000,
      statusAktif: true,
      createdAt: "2025-03-04T01:00:00.000Z",
      updatedAt: nowIso,
      nama: "Rian Pratama",
      noHp: "081298765432",
      idKaryawan: "KTR-2052",
      peran: "kurir",
    },
    {
      id: "usr-kurir-3",
      employeeId: "KTR-2039",
      name: "Ahmad Fauzi",
      email: "ahmad.fauzi@kurirtrack.id",
      phone: "081355667788",
      role: "kurir",
      position: "Kurir Express - Zona Kebayoran",
      area: "Jakarta Selatan (Hub Blok M)",
      joinDate: "2024-11-18",
      status: "Aktif",
      vehicle: "Motor - B 6120 TYZ",
      avatarUrl: makeAvatarSvg("AF", "#047857"),
      tarifPerJam: 18750,
      dailyRate: 150000,
      statusAktif: true,
      createdAt: "2024-11-18T01:00:00.000Z",
      updatedAt: nowIso,
      nama: "Ahmad Fauzi",
      noHp: "081355667788",
      idKaryawan: "KTR-2039",
      peran: "kurir",
    },
    {
      id: "usr-kurir-4",
      employeeId: "KTR-2061",
      name: "Dedi Kurniawan",
      email: "dedi.kurniawan@kurirtrack.id",
      phone: "081377889900",
      role: "kurir",
      position: "Kurir Express - Zona Cilandak",
      area: "Jakarta Selatan (Hub Cilandak)",
      joinDate: "2025-05-20",
      status: "Aktif",
      vehicle: "Motor - B 7219 PQR",
      avatarUrl: makeAvatarSvg("DK", "#0F766E"),
      tarifPerJam: 18750,
      dailyRate: 150000,
      statusAktif: true,
      createdAt: "2025-05-20T01:00:00.000Z",
      updatedAt: nowIso,
      nama: "Dedi Kurniawan",
      noHp: "081377889900",
      idKaryawan: "KTR-2061",
      peran: "kurir",
    },
    {
      id: "usr-owner-1",
      employeeId: "OWN-0001",
      name: "Hendra Wijaya",
      email: "owner@kurirtrack.id",
      phone: "081122334455",
      role: "owner",
      position: "Owner & Fleet Operations",
      area: "DKI Jakarta (Head Office)",
      joinDate: "2024-01-05",
      status: "Aktif",
      vehicle: "-",
      avatarUrl: makeAvatarSvg("HW", "#0F172A"),
      tarifPerJam: 0,
      dailyRate: 0,
      statusAktif: true,
      createdAt: "2024-01-05T01:00:00.000Z",
      updatedAt: nowIso,
      nama: "Hendra Wijaya",
      noHp: "081122334455",
      idKaryawan: "OWN-0001",
      peran: "owner",
    },
  ];

  const users: Record<string, KurirUser> = {};
  const userIndex: Record<string, UserIndexEntry> = {};
  const credentials: Record<string, CredentialRecord> = {};

  for (const u of userList) {
    users[u.id] = u;
    Object.assign(userIndex, buildUserIndexEntries(u, nowIso));
    const hashed = hashPasswordScrypt(defaultDemoPassword);
    credentials[u.id] = {
      userId: u.id,
      passwordHash: hashed.passwordHash,
      salt: hashed.salt,
      algoritma: hashed.algoritma,
      diubahPada: nowIso,
    };
  }

  const attTodayRaw: AttendanceRecord[] = [
    {
      id: "att-101",
      userId: "usr-kurir-2",
      date: todayStr,
      tanggal: todayStr,
      waktu: `${todayStr}T16:45:09+07:00`,
      tipe: "clock_out",
      shiftId: `shift-${todayStr}-usr-kurir-2`,
      clockInAt: `${todayStr}T08:02:14+07:00`,
      clockInLat: -6.224612,
      clockInLng: 106.85112,
      clockInAccuracy: 8,
      clockInAddress: "Tebet Barat, Jakarta Selatan",
      clockInPhoto: makeSelfieBadgeSvg(
        "Rian Pratama",
        "CLOCK-IN",
        "08:02 WIB",
        "#0F766E",
      ),
      clockOutAt: `${todayStr}T16:45:09+07:00`,
      clockOutLat: -6.23814,
      clockOutLng: 106.84231,
      clockOutAccuracy: 10,
      clockOutAddress: "Pancoran, Jakarta Selatan",
      clockOutPhoto: makeSelfieBadgeSvg(
        "Rian Pratama",
        "CLOCK-OUT",
        "16:45 WIB",
        "#B45309",
      ),
      fotoVerifikasi: makeSelfieBadgeSvg(
        "Rian Pratama",
        "CLOCK-OUT",
        "16:45 WIB",
        "#B45309",
      ),
      koordinat: { lat: -6.23814, lng: 106.84231, akurasi: 10 },
      slaStatus: "on_time",
      statusSla: "on_time",
      lateMinutes: 0,
      courierName: "Rian Pratama",
      employeeId: "KTR-2052",
      hourlyRate: 18750,
      dailyRate: 150000,
    },
    {
      id: "att-102",
      userId: "usr-kurir-3",
      date: todayStr,
      tanggal: todayStr,
      waktu: `${todayStr}T07:40:05+07:00`,
      tipe: "clock_in",
      shiftId: `shift-${todayStr}-usr-kurir-3`,
      clockInAt: `${todayStr}T07:40:05+07:00`,
      clockInLat: -6.24418,
      clockInLng: 106.79825,
      clockInAccuracy: 6,
      clockInAddress: "Kebayoran Baru, Jakarta Selatan",
      clockInPhoto: makeSelfieBadgeSvg(
        "Ahmad Fauzi",
        "CLOCK-IN",
        "07:40 WIB",
        "#0F766E",
      ),
      clockOutAt: null,
      clockOutLat: null,
      clockOutLng: null,
      clockOutAccuracy: null,
      clockOutAddress: null,
      clockOutPhoto: null,
      fotoVerifikasi: makeSelfieBadgeSvg(
        "Ahmad Fauzi",
        "CLOCK-IN",
        "07:40 WIB",
        "#0F766E",
      ),
      koordinat: { lat: -6.24418, lng: 106.79825, akurasi: 6 },
      slaStatus: "on_time",
      statusSla: "on_time",
      lateMinutes: 0,
      courierName: "Ahmad Fauzi",
      employeeId: "KTR-2039",
      hourlyRate: 18750,
      dailyRate: 150000,
    },
    {
      id: "att-105",
      userId: "usr-kurir-4",
      date: todayStr,
      tanggal: todayStr,
      waktu: `${todayStr}T08:27:10+07:00`,
      tipe: "clock_in",
      shiftId: `shift-${todayStr}-usr-kurir-4`,
      clockInAt: `${todayStr}T08:27:10+07:00`,
      clockInLat: -6.271,
      clockInLng: 106.822,
      clockInAccuracy: 9,
      clockInAddress: "Cilandak Barat, Jakarta Selatan",
      clockInPhoto: makeSelfieBadgeSvg(
        "Dedi Kurniawan",
        "CLOCK-IN",
        "08:27 WIB",
        "#0F766E",
      ),
      clockOutAt: null,
      clockOutLat: null,
      clockOutLng: null,
      clockOutAccuracy: null,
      clockOutAddress: null,
      clockOutPhoto: null,
      fotoVerifikasi: makeSelfieBadgeSvg(
        "Dedi Kurniawan",
        "CLOCK-IN",
        "08:27 WIB",
        "#0F766E",
      ),
      koordinat: { lat: -6.271, lng: 106.822, akurasi: 9 },
      slaStatus: "late",
      statusSla: "late",
      lateMinutes: 12,
      courierName: "Dedi Kurniawan",
      employeeId: "KTR-2061",
      hourlyRate: 18750,
      dailyRate: 150000,
    },
  ];

  const attYesterdayRaw: AttendanceRecord[] = [
    {
      id: "att-103",
      userId: "usr-kurir-1",
      date: yesterdayStr,
      tanggal: yesterdayStr,
      waktu: `${yesterdayStr}T17:10:42+07:00`,
      tipe: "clock_out",
      shiftId: `shift-${yesterdayStr}-usr-kurir-1`,
      clockInAt: `${yesterdayStr}T07:55:19+07:00`,
      clockInLat: -6.26152,
      clockInLng: 106.81064,
      clockInAccuracy: 7,
      clockInAddress: "Kemang Raya, Jakarta Selatan",
      clockInPhoto: makeSelfieBadgeSvg(
        "Budi Santoso",
        "CLOCK-IN",
        "07:55 WIB",
        "#0F766E",
      ),
      clockOutAt: `${yesterdayStr}T17:10:42+07:00`,
      clockOutLat: -6.26804,
      clockOutLng: 106.81508,
      clockOutAccuracy: 9,
      clockOutAddress: "Ampera Raya, Jakarta Selatan",
      clockOutPhoto: makeSelfieBadgeSvg(
        "Budi Santoso",
        "CLOCK-OUT",
        "17:10 WIB",
        "#B45309",
      ),
      fotoVerifikasi: makeSelfieBadgeSvg(
        "Budi Santoso",
        "CLOCK-OUT",
        "17:10 WIB",
        "#B45309",
      ),
      koordinat: { lat: -6.26804, lng: 106.81508, akurasi: 9 },
      slaStatus: "on_time",
      statusSla: "on_time",
      lateMinutes: 0,
      courierName: "Budi Santoso",
      employeeId: "KTR-2048",
      hourlyRate: 18750,
      dailyRate: 150000,
    },
    {
      id: "att-104",
      userId: "usr-kurir-2",
      date: yesterdayStr,
      tanggal: yesterdayStr,
      waktu: `${yesterdayStr}T16:58:11+07:00`,
      tipe: "clock_out",
      shiftId: `shift-${yesterdayStr}-usr-kurir-2`,
      clockInAt: `${yesterdayStr}T08:12:33+07:00`,
      clockInLat: -6.22972,
      clockInLng: 106.82951,
      clockInAccuracy: 11,
      clockInAddress: "Kuningan Timur, Jakarta Selatan",
      clockInPhoto: makeSelfieBadgeSvg(
        "Rian Pratama",
        "CLOCK-IN",
        "08:12 WIB",
        "#0F766E",
      ),
      clockOutAt: `${yesterdayStr}T16:58:11+07:00`,
      clockOutLat: -6.21462,
      clockOutLng: 106.84513,
      clockOutAccuracy: 8,
      clockOutAddress: "Manggarai, Jakarta Selatan",
      clockOutPhoto: makeSelfieBadgeSvg(
        "Rian Pratama",
        "CLOCK-OUT",
        "16:58 WIB",
        "#B45309",
      ),
      fotoVerifikasi: makeSelfieBadgeSvg(
        "Rian Pratama",
        "CLOCK-OUT",
        "16:58 WIB",
        "#B45309",
      ),
      koordinat: { lat: -6.21462, lng: 106.84513, akurasi: 8 },
      slaStatus: "on_time",
      statusSla: "on_time",
      lateMinutes: 0,
      courierName: "Rian Pratama",
      employeeId: "KTR-2052",
      hourlyRate: 18750,
      dailyRate: 150000,
    },
  ];

  const allAttendance = [...attTodayRaw, ...attYesterdayRaw];
  const attendance: Record<string, AttendanceRecord> = {};
  for (const rec of allAttendance) {
    attendance[rec.id] = rec;
  }

  const activeShifts: Record<string, Record<string, ActiveShiftRecord>> = {
    [todayStr]: {
      "usr-kurir-1": {
        shiftId: `shift-${todayStr}-usr-kurir-1`,
        userId: "usr-kurir-1",
        status: "idle",
        recordId: null,
        date: todayStr,
        clockInAt: null,
        clockOutAt: null,
        attendanceMasukId: null,
        attendanceKeluarId: null,
        totalMenit: 0,
        statusSla: null,
        slaStatus: null,
        lastLat: -6.26152,
        lastLng: 106.81064,
        lastAddress: "Kemang Raya, Jakarta Selatan",
        updatedAt: nowIso,
      },
      "usr-kurir-2": {
        shiftId: attTodayRaw[0].shiftId,
        userId: "usr-kurir-2",
        status: "completed",
        recordId: "att-101",
        date: todayStr,
        clockInAt: attTodayRaw[0].clockInAt,
        clockOutAt: attTodayRaw[0].clockOutAt,
        attendanceMasukId: "att-101",
        attendanceKeluarId: "att-101",
        totalMenit: computeShiftMinutes(
          attTodayRaw[0].clockInAt,
          attTodayRaw[0].clockOutAt,
        ),
        statusSla: "on_time",
        slaStatus: "on_time",
        lastLat: attTodayRaw[0].clockOutLat,
        lastLng: attTodayRaw[0].clockOutLng,
        lastAddress: attTodayRaw[0].clockOutAddress,
        updatedAt: nowIso,
      },
      "usr-kurir-3": {
        shiftId: attTodayRaw[1].shiftId,
        userId: "usr-kurir-3",
        status: "working",
        recordId: "att-102",
        date: todayStr,
        clockInAt: attTodayRaw[1].clockInAt,
        clockOutAt: null,
        attendanceMasukId: "att-102",
        attendanceKeluarId: null,
        totalMenit: 0,
        statusSla: "on_time",
        slaStatus: "on_time",
        lastLat: attTodayRaw[1].clockInLat,
        lastLng: attTodayRaw[1].clockInLng,
        lastAddress: attTodayRaw[1].clockInAddress,
        updatedAt: nowIso,
      },
      "usr-kurir-4": {
        shiftId: attTodayRaw[2].shiftId,
        userId: "usr-kurir-4",
        status: "working",
        recordId: "att-105",
        date: todayStr,
        clockInAt: attTodayRaw[2].clockInAt,
        clockOutAt: null,
        attendanceMasukId: "att-105",
        attendanceKeluarId: null,
        totalMenit: 0,
        statusSla: "late",
        slaStatus: "late",
        lastLat: attTodayRaw[2].clockInLat,
        lastLng: attTodayRaw[2].clockInLng,
        lastAddress: attTodayRaw[2].clockInAddress,
        updatedAt: nowIso,
      },
    },
  };

  const dailySummary: Record<
    string,
    Record<string, DailyUserSummaryRecord>
  > = {};
  for (const [dateKey, list] of [
    [todayStr, attTodayRaw],
    [yesterdayStr, attYesterdayRaw],
  ] as const) {
    dailySummary[dateKey] = {};
    const byUser = new Map<string, AttendanceRecord[]>();
    for (const r of list) {
      const arr = byUser.get(r.userId) || [];
      arr.push(r);
      byUser.set(r.userId, arr);
    }
    for (const [uid, recs] of byUser.entries()) {
      dailySummary[dateKey][uid] = buildDailyUserSummary(
        dateKey,
        uid,
        recs,
        slaConfig,
      );
    }
  }

  const courierSettings: RtdbSchema["courierSettings"] = {
    "usr-kurir-1": {
      courierId: "usr-kurir-1",
      workDays: [1, 2, 3, 4, 5, 6],
      defaultStartTime: "08:00",
      defaultEndTime: "17:00",
      lateToleranceMinutes: 15,
      workLocation: {
        name: "Hub Ampera",
        lat: -6.26152,
        lng: 106.81064,
        radiusMeters: 200,
      },
      checkpoints: [
        {
          id: "cp-hub-ampera",
          name: "Hub Ampera",
          lat: -6.26152,
          lng: 106.81064,
          radiusMeters: 200,
          purpose: "both",
          active: true,
        },
      ],
      updatedBy: "system",
      updatedAt: nowIso,
    },
  };

  return {
    users,
    userIndex,
    credentials,
    sessions: {},
    attendance,
    activeShifts,
    slaConfig,
    dailySummary,
    shiftSchedules: {},
    scheduleIndex: {},
    leaveRequests: {},
    leaveIndex: {},
    courierSettings,
    passwordResets: {},
    auditLog: {},
  };
}

// ============================================================================
// Transport: Firebase Admin SDK, REST API (Cloud & Emulator), Local JSON
// ============================================================================

async function getFirebaseAdminDatabase(
  databaseURL: string,
): Promise<Database | null> {
  if (!databaseURL) return null;

  if (!cachedAdminDb || cachedAdminDb.url !== databaseURL) {
    cachedAdminDb = {
      url: databaseURL,
      promise: (async () => {
        const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
        const hasAdc = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
        if (!serviceAccountJson && !hasAdc) {
          return null;
        }

        const adminApp = await import("firebase-admin/app");
        const adminDb = await import("firebase-admin/database");

        const existingApps = adminApp.getApps();
        const appName = "kurirtracker-rtdb";
        const matched = existingApps.find((a) => a.name === appName);
        if (matched) {
          return adminDb.getDatabase(matched);
        }

        const app = serviceAccountJson
          ? adminApp.initializeApp(
              {
                credential: adminApp.cert(JSON.parse(serviceAccountJson)),
                databaseURL,
              },
              appName,
            )
          : adminApp.initializeApp(
              {
                credential: adminApp.applicationDefault(),
                databaseURL,
              },
              appName,
            );

        return adminDb.getDatabase(app);
      })(),
    };
  }

  return cachedAdminDb.promise;
}

function readLocalRtdb(): RtdbSchema {
  const filePath = getLocalRtdbPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(/* turbopackIgnore: true */ filePath)) {
    const seed = buildSeedRtdb();
    writeLocalRtdb(seed);
    return seed;
  }
  const rawText = fs.readFileSync(/* turbopackIgnore: true */ filePath, "utf8");
  return JSON.parse(rawText) as RtdbSchema;
}

function writeLocalRtdb(data: RtdbSchema): void {
  const filePath = getLocalRtdbPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

function getByPath(obj: Record<string, unknown>, nodePath: string): unknown {
  const segments = nodePath.split("/").filter(Boolean);
  let curr: unknown = obj;
  for (const seg of segments) {
    if (curr == null || typeof curr !== "object") return null;
    curr = (curr as Record<string, unknown>)[seg];
  }
  return curr ?? null;
}

function setByPath(
  obj: Record<string, unknown>,
  nodePath: string,
  value: unknown,
): void {
  const segments = nodePath.split("/").filter(Boolean);
  if (segments.length === 0) return;
  let curr: Record<string, unknown> = obj;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (curr[seg] == null || typeof curr[seg] !== "object") {
      curr[seg] = {};
    }
    curr = curr[seg] as Record<string, unknown>;
  }
  const last = segments[segments.length - 1];
  if (value === null || value === undefined) {
    delete curr[last];
  } else {
    curr[last] = value;
  }
}

function buildRestUrl(
  baseUrl: string,
  nodePath: string,
  options?: { namespace?: string; authToken?: string },
): string {
  const cleanSegments = nodePath
    .split("/")
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg));
  const pathPart =
    cleanSegments.length > 0 ? `/${cleanSegments.join("/")}` : "/";
  const params = new URLSearchParams();
  if (options?.namespace) {
    params.set("ns", options.namespace);
  }
  if (options?.authToken) {
    params.set("auth", options.authToken);
  }
  const query = params.toString();
  return `${baseUrl}${pathPart}.json${query ? `?${query}` : ""}`;
}

async function restRtdbFetch<T>(
  mode: "firebase-rtdb" | "firebase-rtdb-emulator",
  nodePath: string,
  method: "GET" | "PUT" | "PATCH" | "DELETE" = "GET",
  body?: unknown,
): Promise<T | null> {
  const url =
    mode === "firebase-rtdb-emulator"
      ? buildRestUrl(`http://${getConfiguredEmulatorHost()}`, nodePath, {
          namespace: getEmulatorNamespace(),
          authToken: "owner",
        })
      : buildRestUrl(getConfiguredFirebaseUrl(), nodePath, {
          authToken: process.env.FIREBASE_DATABASE_SECRET?.trim() || undefined,
        });

  const res = await fetch(url, {
    method,
    headers:
      body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(
      `Firebase RTDB REST error (${res.status}): ${await res.text()}`,
    );
  }
  return (await res.json()) as T | null;
}

export async function rtdbGet<T>(nodePath: string): Promise<T | null> {
  const mode = getStorageMode();
  if (mode === "firebase-rtdb") {
    const adminDb = await getFirebaseAdminDatabase(getConfiguredFirebaseUrl());
    if (adminDb) {
      const snap = await adminDb.ref(nodePath).get();
      return snap.exists() ? (snap.val() as T) : null;
    }
    return restRtdbFetch<T>("firebase-rtdb", nodePath, "GET");
  }

  if (mode === "firebase-rtdb-emulator") {
    return restRtdbFetch<T>("firebase-rtdb-emulator", nodePath, "GET");
  }

  const local = readLocalRtdb();
  return getByPath(
    local as unknown as Record<string, unknown>,
    nodePath,
  ) as T | null;
}

export async function rtdbSet(nodePath: string, value: unknown): Promise<void> {
  const mode = getStorageMode();
  if (mode === "firebase-rtdb") {
    const adminDb = await getFirebaseAdminDatabase(getConfiguredFirebaseUrl());
    if (adminDb) {
      await adminDb.ref(nodePath).set(value);
      return;
    }
    await restRtdbFetch("firebase-rtdb", nodePath, "PUT", value);
    return;
  }

  if (mode === "firebase-rtdb-emulator") {
    await restRtdbFetch("firebase-rtdb-emulator", nodePath, "PUT", value);
    return;
  }

  const local = readLocalRtdb();
  setByPath(local as unknown as Record<string, unknown>, nodePath, value);
  writeLocalRtdb(local);
}

export async function rtdbRemove(nodePath: string): Promise<void> {
  const mode = getStorageMode();
  if (mode === "firebase-rtdb") {
    const adminDb = await getFirebaseAdminDatabase(getConfiguredFirebaseUrl());
    if (adminDb) {
      await adminDb.ref(nodePath).remove();
      return;
    }
    await restRtdbFetch("firebase-rtdb", nodePath, "DELETE");
    return;
  }

  if (mode === "firebase-rtdb-emulator") {
    await restRtdbFetch("firebase-rtdb-emulator", nodePath, "DELETE");
    return;
  }

  const local = readLocalRtdb();
  setByPath(local as unknown as Record<string, unknown>, nodePath, null);
  writeLocalRtdb(local);
}

/**
 * Menulis beberapa path RTDB sekaligus secara atomik (multi-location update).
 * Nilai `null` pada path tertentu akan menghapus node pada path tersebut.
 */
export async function rtdbMultiUpdate(
  updates: Record<string, unknown>,
): Promise<void> {
  const normalized: Record<string, unknown> = {};
  for (const [rawPath, val] of Object.entries(updates)) {
    const cleanPath = rawPath.replace(/^\/+|\/+$/g, "");
    if (!cleanPath) continue;
    normalized[cleanPath] = val;
  }
  if (Object.keys(normalized).length === 0) return;

  const mode = getStorageMode();
  if (mode === "firebase-rtdb") {
    const adminDb = await getFirebaseAdminDatabase(getConfiguredFirebaseUrl());
    if (adminDb) {
      await adminDb.ref().update(normalized);
      return;
    }
    await restRtdbFetch("firebase-rtdb", "", "PATCH", normalized);
    return;
  }

  if (mode === "firebase-rtdb-emulator") {
    await restRtdbFetch("firebase-rtdb-emulator", "", "PATCH", normalized);
    return;
  }

  const local = readLocalRtdb();
  const rootObj = local as unknown as Record<string, unknown>;
  for (const [nodePath, val] of Object.entries(normalized)) {
    setByPath(rootObj, nodePath, val);
  }
  writeLocalRtdb(local);
}

/**
 * Memastikan node dasar RTDB sudah terisi dan memigrasikan data legacy
 * (menghapus password teks polos pada `users` -> hash scrypt di `credentials` + `userIndex`).
 */
export async function ensureRtdbSeeded(): Promise<void> {
  const existingUsers =
    await rtdbGet<Record<string, Record<string, unknown>>>("users");
  if (!existingUsers || Object.keys(existingUsers).length === 0) {
    const seed = buildSeedRtdb();
    await rtdbMultiUpdate({
      users: seed.users,
      userIndex: seed.userIndex,
      credentials: seed.credentials,
      sessions: seed.sessions,
      attendance: seed.attendance,
      activeShifts: seed.activeShifts,
      slaConfig: seed.slaConfig,
      dailySummary: seed.dailySummary,
      shiftSchedules: seed.shiftSchedules ?? {},
      scheduleIndex: seed.scheduleIndex ?? {},
      leaveRequests: seed.leaveRequests ?? {},
      leaveIndex: seed.leaveIndex ?? {},
      courierSettings: seed.courierSettings ?? {},
      passwordResets: seed.passwordResets ?? {},
      auditLog: seed.auditLog,
    });
    return;
  }

  // Migrasi aman jika RTDB legacy sudah memiliki `users` tanpa `credentials` / `userIndex`
  const [existingCreds, existingIndex, existingSla, existingCourierSettings] =
    await Promise.all([
      rtdbGet<Record<string, CredentialRecord>>("credentials"),
      rtdbGet<Record<string, UserIndexEntry | string>>("userIndex"),
      rtdbGet<Partial<SlaConfig>>("slaConfig"),
      rtdbGet<RtdbSchema["courierSettings"]>("courierSettings"),
    ]);

  const migrationUpdates: Record<string, unknown> = {};
  const nowIso = new Date().toISOString();
  const fallbackPassword = process.env.KURIR_DEMO_PASSWORD || "password123";

  for (const [uid, rawUser] of Object.entries(existingUsers)) {
    if (!rawUser || typeof rawUser !== "object") continue;
    const legacyPassword =
      typeof rawUser.password === "string" && rawUser.password.length > 0
        ? rawUser.password
        : null;
    const normalizedUser = normalizeUser(rawUser, uid);

    if (
      legacyPassword !== null ||
      rawUser.tarifPerJam === undefined ||
      rawUser.statusAktif === undefined
    ) {
      migrationUpdates[`users/${uid}`] = normalizedUser;
    }

    if (!existingCreds?.[uid]) {
      const hashed = hashPasswordScrypt(legacyPassword || fallbackPassword);
      migrationUpdates[`credentials/${uid}`] = {
        userId: uid,
        passwordHash: hashed.passwordHash,
        salt: hashed.salt,
        algoritma: hashed.algoritma,
        diubahPada: nowIso,
      } satisfies CredentialRecord;
    }

    const indexEntries = buildUserIndexEntries(normalizedUser, nowIso);
    for (const [key, entry] of Object.entries(indexEntries)) {
      if (!existingIndex?.[key]) {
        migrationUpdates[`userIndex/${key}`] = entry;
      }
    }
  }

  if (
    !existingSla ||
    !existingSla.targetMasuk ||
    existingSla.ambangKepatuhan === undefined
  ) {
    migrationUpdates["slaConfig"] = normalizeSlaConfig(existingSla);
  }

  if (
    (!existingCourierSettings ||
      Object.keys(existingCourierSettings).length === 0) &&
    existingUsers["usr-kurir-1"]
  ) {
    migrationUpdates["courierSettings/usr-kurir-1"] = {
      courierId: "usr-kurir-1",
      workDays: [1, 2, 3, 4, 5, 6],
      defaultStartTime: "08:00",
      defaultEndTime: "17:00",
      lateToleranceMinutes: 15,
      workLocation: {
        name: "Hub Ampera",
        lat: -6.26152,
        lng: 106.81064,
        radiusMeters: 200,
      },
      checkpoints: [
        {
          id: "cp-hub-ampera",
          name: "Hub Ampera",
          lat: -6.26152,
          lng: 106.81064,
          radiusMeters: 200,
          purpose: "both",
          active: true,
        },
      ],
      updatedBy: "system",
      updatedAt: nowIso,
    };
  }

  if (Object.keys(migrationUpdates).length > 0) {
    await rtdbMultiUpdate(migrationUpdates);
  }
}
