import "server-only";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import type { ServiceAccount } from "firebase-admin/app";
import type { Database } from "firebase-admin/database";
import type {
  ActiveShiftRecord,
  AttendanceRecord,
  CheckpointLogRecord,
  CredentialRecord,
  DailySummaryRecord,
  DailyUserSummaryRecord,
  KurirUser,
  RouteLegSummary,
  RtdbSchema,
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
  "dailySummary",
  "shiftSchedules",
  "scheduleIndex",
  "leaveRequests",
  "leaveIndex",
  "courierSettings",
  "shiftProfiles",
  "checkpointLogs",
  "invoices",
  "passwordResets",
  "rateLimits",
  "auditLog",
] as const;

export const DEFAULT_SHIFT_RULES = {
  startTime: "08:00",
  endTime: "17:00",
  lateToleranceMinutes: 15,
  targetShiftHours: 8,
  dailyRate: 150000,
} as const;

export type StorageMode =
  "firebase-rtdb" | "firebase-rtdb-emulator" | "local-rtdb-json";

let cachedAdminDb: { url: string; promise: Promise<Database | null> } | null =
  null;
const seededStorageKeys = new Set<string>();

export function resetRtdbClientCache(): void {
  cachedAdminDb = null;
  seededStorageKeys.clear();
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
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), "kurirtracker-rtdb.json");
  }
  return path.join(process.cwd(), ".data", "rtdb-local.json");
}

export function isVercelProductionWithoutFirebase(): boolean {
  return (
    process.env.VERCEL === "1" &&
    process.env.VERCEL_ENV === "production" &&
    process.env.KURIR_ALLOW_EPHEMERAL_VERCEL_LOCAL !== "true" &&
    !getConfiguredFirebaseUrl() &&
    !getConfiguredEmulatorHost()
  );
}

export function getStorageMode(): StorageMode {
  const explicitMode = (process.env.KURIR_STORAGE_MODE || "")
    .trim()
    .toLowerCase();
  if (explicitMode === "local" || explicitMode === "local-rtdb-json") {
    if (isVercelProductionWithoutFirebase()) {
      throw new Error(
        "Konfigurasi Firebase RTDB wajib diisi di Vercel Production (FIREBASE_RTDB_URL / FIREBASE_DATABASE_URL). Mode local /tmp dinonaktifkan agar data tidak hilang.",
      );
    }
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
    if (!getConfiguredFirebaseUrl() && isVercelProductionWithoutFirebase()) {
      throw new Error(
        "FIREBASE_RTDB_URL atau FIREBASE_DATABASE_URL belum diatur di Vercel Production.",
      );
    }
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
  if (isVercelProductionWithoutFirebase()) {
    throw new Error(
      "Konfigurasi Firebase RTDB wajib diisi di Vercel Production (FIREBASE_RTDB_URL / FIREBASE_DATABASE_URL). Fallback lokal /tmp dinonaktifkan agar data tidak hilang.",
    );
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

export function normalizeUser(
  raw: Record<string, unknown>,
  fallbackId?: string,
): KurirUser {
  const id = String(raw.id || fallbackId || "");
  const role: UserRole =
    raw.role === "administrator" ||
    raw.peran === "administrator" ||
    raw.role === "owner" ||
    raw.peran === "owner"
      ? "administrator"
      : "kurir";
  const name = String(raw.name || raw.nama || "Pengguna");
  const email = String(raw.email || "");
  const phone = String(raw.phone || raw.noHp || "");
  const employeeId = String(raw.employeeId || raw.idKaryawan || id);
  const dailyRate =
    typeof raw.dailyRate === "number"
      ? raw.dailyRate
      : role === "administrator"
        ? 0
        : DEFAULT_SHIFT_RULES.dailyRate;
  const invoicingRate =
    typeof raw.invoicingRate === "number" && raw.invoicingRate >= 0
      ? raw.invoicingRate
      : null;
  const tarifPerJam =
    typeof raw.tarifPerJam === "number"
      ? raw.tarifPerJam
      : role === "administrator"
        ? 0
        : Math.round(dailyRate / DEFAULT_SHIFT_RULES.targetShiftHours);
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
    firstName: typeof raw.firstName === "string" ? raw.firstName : null,
    middleName: typeof raw.middleName === "string" ? raw.middleName : null,
    lastName: typeof raw.lastName === "string" ? raw.lastName : null,
    email,
    phone,
    role,
    position: String(
      raw.position || (role === "administrator" ? "Administrator" : "Kurir"),
    ),
    area: String(raw.area || "-"),
    joinDate: String(raw.joinDate || formatDateYmd()),
    status: statusStr,
    vehicle: String(raw.vehicle || ""),
    vehiclePlate:
      typeof raw.vehiclePlate === "string" ? raw.vehiclePlate : null,
    avatarUrl: String(raw.avatarUrl || ""),
    tarifPerJam,
    dailyRate,
    invoicingRate,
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

export { sanitizeUserForActor } from "@/lib/domain/user-domain";

export function computeSlaFromClockIn(
  clockInIso: string,
  options?: { startTime?: string; lateToleranceMinutes?: number },
): { slaStatus: SlaStatus; lateMinutes: number } {
  const startTime = options?.startTime || DEFAULT_SHIFT_RULES.startTime;
  const tolerance =
    typeof options?.lateToleranceMinutes === "number"
      ? options.lateToleranceMinutes
      : DEFAULT_SHIFT_RULES.lateToleranceMinutes;
  const [hStr, mStr] = startTime.split(":");
  const deadlineMinutes =
    Number(hStr || 8) * 60 + Number(mStr || 0) + tolerance;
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
  let totalCheckpoints = 0;
  let totalDistanceMeters = 0;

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
    if (
      typeof r.checkpointCount === "number" &&
      Number.isFinite(r.checkpointCount)
    ) {
      totalCheckpoints += r.checkpointCount;
    }
    if (
      typeof r.totalDistanceMeters === "number" &&
      Number.isFinite(r.totalDistanceMeters)
    ) {
      totalDistanceMeters += r.totalDistanceMeters;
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
    totalCheckpoints,
    totalDistanceMeters: Math.round(totalDistanceMeters),
    slaRate,
    updatedAt: new Date().toISOString(),
  };
}

export function buildDailyUserSummary(
  date: string,
  userId: string,
  userRecords: AttendanceRecord[],
): DailyUserSummaryRecord {
  let totalMenit = 0;
  let terlambat = 0;
  let biayaEstimasi = 0;
  let totalCheckpoints = 0;
  let totalDistanceMeters = 0;

  for (const r of userRecords) {
    totalMenit += computeShiftMinutes(r.clockInAt, r.clockOutAt);
    if (r.slaStatus === "late") {
      terlambat += 1;
    }
    const baseRate =
      typeof r.dailyRate === "number" && r.dailyRate > 0
        ? r.dailyRate
        : DEFAULT_SHIFT_RULES.dailyRate;
    biayaEstimasi += baseRate;
    if (
      typeof r.checkpointCount === "number" &&
      Number.isFinite(r.checkpointCount)
    ) {
      totalCheckpoints += r.checkpointCount;
    }
    if (
      typeof r.totalDistanceMeters === "number" &&
      Number.isFinite(r.totalDistanceMeters)
    ) {
      totalDistanceMeters += r.totalDistanceMeters;
    }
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
    totalCheckpoints,
    totalDistanceMeters: Math.round(totalDistanceMeters),
    updatedAt: new Date().toISOString(),
  };
}

function normalizeRouteLegs(raw: unknown): RouteLegSummary[] {
  if (!Array.isArray(raw)) return [];
  const out: RouteLegSummary[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const lat = Number(obj.lat);
    const lng = Number(obj.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const type =
      obj.type === "clock_in" ||
      obj.type === "checkpoint" ||
      obj.type === "clock_out"
        ? obj.type
        : "checkpoint";
    const distanceMethod =
      obj.distanceMethod === "road" ||
      obj.distanceMethod === "haversine" ||
      obj.distanceMethod === "origin"
        ? obj.distanceMethod
        : "haversine";
    out.push({
      type,
      sequence: Number.isFinite(Number(obj.sequence))
        ? Number(obj.sequence)
        : out.length,
      checkpointLogId: obj.checkpointLogId ? String(obj.checkpointLogId) : null,
      label: String(
        obj.label ||
          (type === "clock_in"
            ? "Clock-In"
            : type === "clock_out"
              ? "Clock-Out"
              : "Checkpoint"),
      ),
      time: String(obj.time || new Date().toISOString()),
      lat,
      lng,
      distanceFromPrevMeters: Number.isFinite(
        Number(obj.distanceFromPrevMeters),
      )
        ? Math.max(0, Math.round(Number(obj.distanceFromPrevMeters)))
        : 0,
      cumulativeDistanceMeters: Number.isFinite(
        Number(obj.cumulativeDistanceMeters),
      )
        ? Math.max(0, Math.round(Number(obj.cumulativeDistanceMeters)))
        : 0,
      distanceMethod,
    });
  }
  return out;
}

export function normalizeCheckpointLogRecord(
  raw: Record<string, unknown>,
  fallbackId?: string,
): CheckpointLogRecord {
  const latRaw = Number(raw.lat);
  const lngRaw = Number(raw.lng);
  const lat = Number.isFinite(latRaw) ? latRaw : 0;
  const lng = Number.isFinite(lngRaw) ? lngRaw : 0;
  const date = String(raw.date || raw.tanggal || formatDateYmd());
  const waktu = String(raw.waktu || raw.createdAt || new Date().toISOString());
  const prevLat =
    raw.prevLat != null && Number.isFinite(Number(raw.prevLat))
      ? Number(raw.prevLat)
      : null;
  const prevLng =
    raw.prevLng != null && Number.isFinite(Number(raw.prevLng))
      ? Number(raw.prevLng)
      : null;
  return {
    id: String(raw.id || fallbackId || `chk-${Date.now()}`),
    userId: String(raw.userId || ""),
    courierName: String(raw.courierName || "Kurir"),
    employeeId: String(raw.employeeId || "-"),
    attendanceId: raw.attendanceId ? String(raw.attendanceId) : null,
    shiftId: raw.shiftId ? String(raw.shiftId) : null,
    sequence:
      raw.sequence != null && Number.isFinite(Number(raw.sequence))
        ? Number(raw.sequence)
        : undefined,
    date,
    tanggal: date,
    waktu,
    lat,
    lng,
    accuracy:
      raw.accuracy != null && Number.isFinite(Number(raw.accuracy))
        ? Math.max(0, Math.round(Number(raw.accuracy)))
        : 0,
    locationLabel: String(raw.locationLabel || "Checkpoint Lapangan"),
    note: raw.note ? String(raw.note) : null,
    photoDataUrl: String(raw.photoDataUrl || ""),
    prevLat,
    prevLng,
    prevLabel: raw.prevLabel ? String(raw.prevLabel) : null,
    distanceFromPrevMeters:
      raw.distanceFromPrevMeters != null &&
      Number.isFinite(Number(raw.distanceFromPrevMeters))
        ? Math.max(0, Math.round(Number(raw.distanceFromPrevMeters)))
        : 0,
    cumulativeDistanceMeters:
      raw.cumulativeDistanceMeters != null &&
      Number.isFinite(Number(raw.cumulativeDistanceMeters))
        ? Math.max(0, Math.round(Number(raw.cumulativeDistanceMeters)))
        : 0,
    distanceMethod:
      raw.distanceMethod === "road" || raw.distanceMethod === "haversine"
        ? raw.distanceMethod
        : "haversine",
    createdAt: String(raw.createdAt || waktu),
  };
}

export function normalizeAttendanceRecord(
  raw: Record<string, unknown>,
  usersMap?: Record<string, KurirUser>,
): AttendanceRecord {
  const userId = String(raw.userId || "");
  const courier = usersMap?.[userId];
  const date = String(raw.date || raw.tanggal || formatDateYmd());
  const clockInAt = String(
    raw.clockInAt || raw.waktu || new Date().toISOString(),
  );
  const clockOutAt = raw.clockOutAt ? String(raw.clockOutAt) : null;
  const parsedInLat = Number(
    raw.clockInLat ?? (raw.koordinat as { lat?: number } | undefined)?.lat ?? 0,
  );
  const parsedInLng = Number(
    raw.clockInLng ?? (raw.koordinat as { lng?: number } | undefined)?.lng ?? 0,
  );
  const clockInLat = Number.isFinite(parsedInLat) ? parsedInLat : 0;
  const clockInLng = Number.isFinite(parsedInLng) ? parsedInLng : 0;
  const parsedInAcc = Number(
    raw.clockInAccuracy ??
      (raw.koordinat as { akurasi?: number } | undefined)?.akurasi ??
      10,
  );
  const clockInAccuracy = Number.isFinite(parsedInAcc) ? parsedInAcc : 10;
  const clockOutLat =
    raw.clockOutLat != null && Number.isFinite(Number(raw.clockOutLat))
      ? Number(raw.clockOutLat)
      : null;
  const clockOutLng =
    raw.clockOutLng != null && Number.isFinite(Number(raw.clockOutLng))
      ? Number(raw.clockOutLng)
      : null;
  const clockOutAccuracy =
    raw.clockOutAccuracy != null &&
    Number.isFinite(Number(raw.clockOutAccuracy))
      ? Number(raw.clockOutAccuracy)
      : null;
  const slaStatus: SlaStatus =
    raw.slaStatus === "late" || raw.statusSla === "late" ? "late" : "on_time";
  const dailyRate =
    typeof raw.dailyRate === "number" && raw.dailyRate > 0
      ? raw.dailyRate
      : courier?.dailyRate || DEFAULT_SHIFT_RULES.dailyRate;
  const invoicingRate =
    typeof raw.invoicingRate === "number" && raw.invoicingRate > 0
      ? raw.invoicingRate
      : null;
  const hourlyRate =
    typeof raw.hourlyRate === "number" && raw.hourlyRate > 0
      ? raw.hourlyRate
      : courier?.tarifPerJam ||
        Math.round(dailyRate / DEFAULT_SHIFT_RULES.targetShiftHours);
  const id = String(raw.id || `att-${date}-${userId}`);
  const clockInPhoto = String(raw.clockInPhoto || raw.fotoVerifikasi || "");
  const clockOutPhoto = raw.clockOutPhoto ? String(raw.clockOutPhoto) : null;
  const routeLegs = normalizeRouteLegs(raw.routeLegs);
  const checkpointCount =
    raw.checkpointCount != null && Number.isFinite(Number(raw.checkpointCount))
      ? Math.max(0, Math.round(Number(raw.checkpointCount)))
      : routeLegs.filter((l) => l.type === "checkpoint").length;
  const returnLegDistanceMeters =
    raw.returnLegDistanceMeters != null &&
    Number.isFinite(Number(raw.returnLegDistanceMeters))
      ? Math.max(0, Math.round(Number(raw.returnLegDistanceMeters)))
      : 0;
  const totalDistanceMeters =
    raw.totalDistanceMeters != null &&
    Number.isFinite(Number(raw.totalDistanceMeters))
      ? Math.max(0, Math.round(Number(raw.totalDistanceMeters)))
      : routeLegs.length > 0
        ? routeLegs[routeLegs.length - 1].cumulativeDistanceMeters
        : 0;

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
    lateMinutes: Number.isFinite(Number(raw.lateMinutes))
      ? Number(raw.lateMinutes)
      : 0,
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
    invoicingRate,
    checkpointId: raw.checkpointId ? String(raw.checkpointId) : null,
    checkpointName: raw.checkpointName ? String(raw.checkpointName) : null,
    clockInDistanceMeters:
      raw.clockInDistanceMeters != null &&
      Number.isFinite(Number(raw.clockInDistanceMeters))
        ? Number(raw.clockInDistanceMeters)
        : null,
    clockOutDistanceMeters:
      raw.clockOutDistanceMeters != null &&
      Number.isFinite(Number(raw.clockOutDistanceMeters))
        ? Number(raw.clockOutDistanceMeters)
        : null,
    checkpointRadiusMeters:
      raw.checkpointRadiusMeters != null &&
      Number.isFinite(Number(raw.checkpointRadiusMeters))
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
    checkpointCount,
    returnLegDistanceMeters,
    returnLegMethod:
      raw.returnLegMethod === "road" || raw.returnLegMethod === "haversine"
        ? raw.returnLegMethod
        : null,
    totalDistanceMeters,
    routeLegs,
  };
}

/**
 * Membaca node `attendance` baik bentuk PRD v2 flat (`attendance/{attendanceId}`)
 * maupun bentuk legacy bertingkat (`attendance/{YYYY-MM-DD}/{recordId}`).
 */
export function flattenAttendanceRecords(
  raw: RtdbSchema["attendance"] | Record<string, unknown> | null | undefined,
  usersMap?: Record<string, KurirUser>,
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
  if (!raw || typeof raw !== "object" || !targetDate) return {};
  const result: Record<string, ActiveShiftRecord> = {};

  // Muat entri legacy (`activeShifts/{userId}`) HANYA jika berasal dari `targetDate`
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    const obj = value as Record<string, unknown>;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof obj.status === "string") {
      const legacyDate = obj.date
        ? String(obj.date)
        : obj.clockInAt
          ? formatDateYmd(new Date(String(obj.clockInAt)))
          : "";
      if (legacyDate === targetDate) {
        result[key] = normalizeActiveShift(obj, targetDate, key);
      }
    }
  }

  // Muat entri PRD v2 hanya untuk tanggal target (`activeShifts/{targetDate}/{userId}`),
  // tidak pernah membawa shift "working" dari hari sebelumnya melewati pergantian hari WIB.
  const byUser = (raw as Record<string, unknown>)[targetDate];
  if (byUser && typeof byUser === "object") {
    for (const [uid, shiftVal] of Object.entries(
      byUser as Record<string, unknown>,
    )) {
      if (!shiftVal || typeof shiftVal !== "object") continue;
      result[uid] = normalizeActiveShift(
        shiftVal as Record<string, unknown>,
        targetDate,
        uid,
      );
    }
  }

  return result;
}

export function buildUserIndexEntries(
  user: Pick<KurirUser, "id" | "email" | "phone" | "employeeId"> & {
    username?: string | null;
  },
  updatedAt: string = new Date().toISOString(),
): Record<string, UserIndexEntry> {
  const entries: Record<string, UserIndexEntry> = {};
  const keys: Array<{ raw: string; keyType?: UserIndexEntry["keyType"] }> = [
    { raw: user.email, keyType: "email" },
    { raw: user.phone, keyType: "phone" },
    { raw: user.employeeId, keyType: "employeeId" },
    ...(user.username ? [{ raw: user.username }] : []),
  ];
  for (const item of keys) {
    if (!item.raw) continue;
    const normalizedKey = normalizeLoginKey(item.raw);
    if (normalizedKey) {
      entries[normalizedKey] = {
        userId: user.id,
        ...(item.keyType ? { keyType: item.keyType } : {}),
        updatedAt,
      };
    }
  }
  return entries;
}

export function createEmptyRtdbSchema(): RtdbSchema {
  return {
    users: {},
    userIndex: {},
    credentials: {},
    sessions: {},
    attendance: {},
    activeShifts: {},
    dailySummary: {},
    shiftSchedules: {},
    scheduleIndex: {},
    leaveRequests: {},
    leaveIndex: {},
    courierSettings: {},
    shiftProfiles: {},
    checkpointLogs: {},
    invoices: {},
    passwordResets: {},
    auditLog: {},
  };
}

// ============================================================================
// Transport: Firebase Admin SDK, REST API (Cloud & Emulator), Local JSON
// ============================================================================

export function parseServiceAccountCredential(
  env: Record<string, string | undefined> = process.env,
): ServiceAccount | null {
  const rawJson = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    const decoded = rawJson.startsWith("{")
      ? rawJson
      : Buffer.from(rawJson, "base64").toString("utf8").trim();
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    const projectId =
      typeof parsed.project_id === "string"
        ? parsed.project_id
        : typeof parsed.projectId === "string"
          ? parsed.projectId
          : undefined;
    const clientEmail =
      typeof parsed.client_email === "string"
        ? parsed.client_email
        : typeof parsed.clientEmail === "string"
          ? parsed.clientEmail
          : undefined;
    const rawKey =
      typeof parsed.private_key === "string"
        ? parsed.private_key
        : typeof parsed.privateKey === "string"
          ? parsed.privateKey
          : undefined;
    const privateKey = rawKey ? rawKey.replace(/\\n/g, "\n") : undefined;
    if (projectId && clientEmail && privateKey) {
      return { projectId, clientEmail, privateKey };
    }
    return parsed as ServiceAccount;
  }

  const projectId = env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = env.FIREBASE_CLIENT_EMAIL?.trim();
  const rawPrivateKey = env.FIREBASE_PRIVATE_KEY?.trim();
  if (projectId && clientEmail && rawPrivateKey) {
    return {
      projectId,
      clientEmail,
      privateKey: rawPrivateKey.replace(/\\n/g, "\n"),
    };
  }

  return null;
}

async function getFirebaseAdminDatabase(
  databaseURL: string,
): Promise<Database | null> {
  if (!databaseURL) return null;

  if (!cachedAdminDb || cachedAdminDb.url !== databaseURL) {
    cachedAdminDb = {
      url: databaseURL,
      promise: (async () => {
        const serviceAccount = parseServiceAccountCredential();
        const hasAdc = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
        if (!serviceAccount && !hasAdc) {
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

        const app = serviceAccount
          ? adminApp.initializeApp(
              {
                credential: adminApp.cert(serviceAccount),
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
    const empty = createEmptyRtdbSchema();
    writeLocalRtdb(empty);
    return empty;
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
  options?: {
    namespace?: string;
    authToken?: string;
    queryParams?: Record<string, string>;
  },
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
  if (options?.queryParams) {
    for (const [k, v] of Object.entries(options.queryParams)) {
      params.set(k, v);
    }
  }
  const query = params.toString();
  return `${baseUrl}${pathPart}.json${query ? `?${query}` : ""}`;
}

async function restRtdbFetch<T>(
  mode: "firebase-rtdb" | "firebase-rtdb-emulator",
  nodePath: string,
  method: "GET" | "PUT" | "PATCH" | "DELETE" = "GET",
  body?: unknown,
  queryParams?: Record<string, string>,
): Promise<T | null> {
  const url =
    mode === "firebase-rtdb-emulator"
      ? buildRestUrl(`http://${getConfiguredEmulatorHost()}`, nodePath, {
          namespace: getEmulatorNamespace(),
          authToken: "owner",
          queryParams,
        })
      : buildRestUrl(getConfiguredFirebaseUrl(), nodePath, {
          authToken: process.env.FIREBASE_DATABASE_SECRET?.trim() || undefined,
          queryParams,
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

/**
 * Query node RTDB berdasarkan child key yang sama persis (`orderByChild` + `equalTo`).
 * Mendukung Admin SDK, REST API, Emulator, dan Local JSON agar tidak melakukan full-scan.
 */
export async function rtdbQueryByChildEqual<T>(
  nodePath: string,
  childKey: string,
  value: string | number | boolean,
): Promise<Record<string, T>> {
  const mode = getStorageMode();
  if (mode === "firebase-rtdb") {
    const adminDb = await getFirebaseAdminDatabase(getConfiguredFirebaseUrl());
    if (adminDb) {
      try {
        const snap = await adminDb
          .ref(nodePath)
          .orderByChild(childKey)
          .equalTo(value)
          .get();
        return snap.exists() ? (snap.val() as Record<string, T>) || {} : {};
      } catch (err) {
        if (err instanceof Error && err.message.includes("Index not defined")) {
          const all = await rtdbGet<Record<string, T>>(nodePath);
          if (!all || typeof all !== "object") return {};
          const matched: Record<string, T> = {};
          for (const [key, item] of Object.entries(all)) {
            if (
              item &&
              typeof item === "object" &&
              (item as Record<string, unknown>)[childKey] === value
            ) {
              matched[key] = item;
            }
          }
          return matched;
        }
        throw err;
      }
    }
    try {
      const res = await restRtdbFetch<Record<string, T>>(
        "firebase-rtdb",
        nodePath,
        "GET",
        undefined,
        {
          orderBy: JSON.stringify(childKey),
          equalTo: JSON.stringify(value),
        },
      );
      return res && typeof res === "object" ? res : {};
    } catch (err) {
      if (err instanceof Error && err.message.includes("Index not defined")) {
        const all = await rtdbGet<Record<string, T>>(nodePath);
        if (!all || typeof all !== "object") return {};
        const matched: Record<string, T> = {};
        for (const [key, item] of Object.entries(all)) {
          if (
            item &&
            typeof item === "object" &&
            (item as Record<string, unknown>)[childKey] === value
          ) {
            matched[key] = item;
          }
        }
        return matched;
      }
      throw err;
    }
  }

  if (mode === "firebase-rtdb-emulator") {
    const res = await restRtdbFetch<Record<string, T>>(
      "firebase-rtdb-emulator",
      nodePath,
      "GET",
      undefined,
      {
        orderBy: JSON.stringify(childKey),
        equalTo: JSON.stringify(value),
      },
    );
    return res && typeof res === "object" ? res : {};
  }

  const local = readLocalRtdb();
  const node = getByPath(
    local as unknown as Record<string, unknown>,
    nodePath,
  ) as Record<string, unknown> | null;
  if (!node || typeof node !== "object") return {};

  const matched: Record<string, T> = {};
  for (const [key, item] of Object.entries(node)) {
    if (
      item &&
      typeof item === "object" &&
      (item as Record<string, unknown>)[childKey] === value
    ) {
      matched[key] = item as T;
    }
  }
  return matched;
}

/**
 * Query node RTDB berdasarkan rentang nilai child key (`orderByChild` + `startAt` / `endAt`).
 */
export async function rtdbQueryByChildRange<T>(
  nodePath: string,
  childKey: string,
  range: { startAt?: string | number; endAt?: string | number },
): Promise<Record<string, T>> {
  const mode = getStorageMode();
  const hasStart = range.startAt !== undefined;
  const hasEnd = range.endAt !== undefined;

  if (!hasStart && !hasEnd) {
    const all = await rtdbGet<Record<string, T>>(nodePath);
    return all && typeof all === "object" ? all : {};
  }

  if (mode === "firebase-rtdb") {
    const adminDb = await getFirebaseAdminDatabase(getConfiguredFirebaseUrl());
    if (adminDb) {
      try {
        let query = adminDb.ref(nodePath).orderByChild(childKey);
        if (hasStart) query = query.startAt(range.startAt!);
        if (hasEnd) query = query.endAt(range.endAt!);
        const snap = await query.get();
        return snap.exists() ? (snap.val() as Record<string, T>) || {} : {};
      } catch (err) {
        if (err instanceof Error && err.message.includes("Index not defined")) {
          const all = await rtdbGet<Record<string, T>>(nodePath);
          if (!all || typeof all !== "object") return {};
          const matched: Record<string, T> = {};
          for (const [key, item] of Object.entries(all)) {
            if (!item || typeof item !== "object") continue;
            const v = (item as Record<string, unknown>)[childKey];
            if (typeof v !== "string" && typeof v !== "number") continue;
            if (hasStart && v < range.startAt!) continue;
            if (hasEnd && v > range.endAt!) continue;
            matched[key] = item;
          }
          return matched;
        }
        throw err;
      }
    }
    const queryParams: Record<string, string> = {
      orderBy: JSON.stringify(childKey),
    };
    if (hasStart) queryParams.startAt = JSON.stringify(range.startAt);
    if (hasEnd) queryParams.endAt = JSON.stringify(range.endAt);
    try {
      const res = await restRtdbFetch<Record<string, T>>(
        "firebase-rtdb",
        nodePath,
        "GET",
        undefined,
        queryParams,
      );
      return res && typeof res === "object" ? res : {};
    } catch (err) {
      if (err instanceof Error && err.message.includes("Index not defined")) {
        const all = await rtdbGet<Record<string, T>>(nodePath);
        if (!all || typeof all !== "object") return {};
        const matched: Record<string, T> = {};
        for (const [key, item] of Object.entries(all)) {
          if (!item || typeof item !== "object") continue;
          const v = (item as Record<string, unknown>)[childKey];
          if (typeof v !== "string" && typeof v !== "number") continue;
          if (hasStart && v < range.startAt!) continue;
          if (hasEnd && v > range.endAt!) continue;
          matched[key] = item;
        }
        return matched;
      }
      throw err;
    }
  }

  if (mode === "firebase-rtdb-emulator") {
    const queryParams: Record<string, string> = {
      orderBy: JSON.stringify(childKey),
    };
    if (hasStart) queryParams.startAt = JSON.stringify(range.startAt);
    if (hasEnd) queryParams.endAt = JSON.stringify(range.endAt);
    const res = await restRtdbFetch<Record<string, T>>(
      "firebase-rtdb-emulator",
      nodePath,
      "GET",
      undefined,
      queryParams,
    );
    return res && typeof res === "object" ? res : {};
  }

  const local = readLocalRtdb();
  const node = getByPath(
    local as unknown as Record<string, unknown>,
    nodePath,
  ) as Record<string, unknown> | null;
  if (!node || typeof node !== "object") return {};

  const matched: Record<string, T> = {};
  for (const [key, item] of Object.entries(node)) {
    if (!item || typeof item !== "object") continue;
    const val = (item as Record<string, unknown>)[childKey];
    if (typeof val !== "string" && typeof val !== "number") continue;
    if (hasStart && val < range.startAt!) continue;
    if (hasEnd && val > range.endAt!) continue;
    matched[key] = item as T;
  }
  return matched;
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

function getCurrentStorageCacheKey(): string {
  const mode = getStorageMode();
  if (mode === "local-rtdb-json") {
    return `${mode}:${getLocalRtdbPath()}`;
  }
  if (mode === "firebase-rtdb-emulator") {
    return `${mode}:${getConfiguredEmulatorHost()}:${getEmulatorNamespace()}`;
  }
  return `${mode}:${getConfiguredFirebaseUrl()}`;
}

/**
 * Memastikan konfigurasi SLA dasar tersedia dan merawat `userIndex` untuk akun eksisting.
 * Tidak melakukan auto-seeding akun/data dummy ataupun menyisipkan kata sandi demo.
 */
export async function ensureRtdbSeeded(): Promise<void> {
  const cacheKey = getCurrentStorageCacheKey();
  if (seededStorageKeys.has(cacheKey)) {
    const mode = getStorageMode();
    if (
      mode !== "local-rtdb-json" ||
      fs.existsSync(/* turbopackIgnore: true */ getLocalRtdbPath())
    ) {
      return;
    }
    seededStorageKeys.delete(cacheKey);
  }

  const [existingUsers, existingIndex] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, UserIndexEntry | string>>("userIndex"),
  ]);

  const updates: Record<string, unknown> = {};
  const nowIso = new Date().toISOString();

  if (existingUsers && typeof existingUsers === "object") {
    for (const [uid, rawUser] of Object.entries(existingUsers)) {
      if (!rawUser || typeof rawUser !== "object") continue;
      const normalizedUser = normalizeUser(rawUser, uid);
      const indexEntries = buildUserIndexEntries(normalizedUser, nowIso);
      for (const [key, entry] of Object.entries(indexEntries)) {
        if (!existingIndex?.[key]) {
          updates[`userIndex/${key}`] = entry;
        }
      }
    }
  }

  if (Object.keys(updates).length > 0) {
    await rtdbMultiUpdate(updates);
  }
  seededStorageKeys.add(cacheKey);
}
