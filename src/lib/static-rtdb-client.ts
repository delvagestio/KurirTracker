import {
  buildInvoiceTotals,
  enrichAttendanceRecord,
} from "@/lib/domain/attendance-domain";
import {
  computeProfileCompletenessPct,
  resolveAllAreaMode,
  sanitizeUserForActor,
} from "@/lib/domain/user-domain";
import {
  checkpointBelongsToShift,
  getWibDateYmd,
  isActiveOpenShiftOnWibDate,
  isShiftOnWibDate,
  WIB_TIMEZONE,
} from "@/lib/geo-distance";
import {
  verifyAttendanceLocation,
  verifyCheckpointAreaLocation,
} from "@/lib/location-verification";
import {
  hasPermission,
  isOwnerRole,
  normalizeUserRole,
} from "@/lib/permissions";
import {
  appendCheckpointToRoute,
  closeRouteWithClockOut,
  rebuildRouteAfterCheckpointChange,
} from "@/lib/route-chain";
import {
  addDaysYmd,
  buildScheduleDays,
  getMondayOfWeekYmd,
  resolveScheduleWindow,
  type LeaveItem,
} from "@/lib/schedule-helpers";
import {
  ALL_AREA_CHECKPOINT_PROFILE_ID,
  ALL_AREA_WORK_LOCATION_PROFILE_ID,
  DEFAULT_ALL_AREA_CHECKPOINT_PROFILE,
  DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE,
  type CheckpointAreaProfileRecord,
  type CourierCheckpoint,
  type CourierWorkLocation,
  type CourierWorkSettings,
  type ManagedCourierAccount,
  type ShiftLocationRule,
  type WorkLocationProfileRecord,
} from "@/types/courier-settings";
import type {
  ActiveShiftRecord,
  AttendanceRecord,
  CheckpointLogRecord,
  DailySummaryRecord,
  DailyUserSummaryRecord,
  InvoiceRecord,
  KurirUser,
  RouteLegSummary,
  ShiftScheduleRecord,
  UserRole,
} from "@/types/kurir";
import type { ShiftProfileRecord } from "@/types/schedule";

const STATIC_RTDB_URL = (
  process.env.NEXT_PUBLIC_FIREBASE_RTDB_URL ||
  "https://db1-kurirtracker-default-default-rtdb.asia-southeast1.firebasedatabase.app"
).replace(/\/+$/, "");

const SESSION_STORAGE_KEY = "kurirtrack_static_session_uid";

const DEFAULT_SHIFT_DEFAULTS = {
  startTime: "08:00",
  endTime: "17:00",
  lateToleranceMinutes: 15,
  targetShiftHours: 8,
  dailyRate: 150000,
} as const;

function parseHmToMinutes(hm: string): number {
  const [hStr, mStr] = (hm || "08:00").split(":");
  const h = Number.parseInt(hStr || "8", 10);
  const m = Number.parseInt(mStr || "0", 10);
  return (Number.isFinite(h) ? h : 8) * 60 + (Number.isFinite(m) ? m : 0);
}

function getWibMinutesFromIso(iso: string): number {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 0;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WIB_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(dt);
  const hour = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value || 0);
  return hour * 60 + minute;
}

function randomHexSuffix(byteLength = 4): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const bytes = new Uint8Array(byteLength);
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj
      .randomUUID()
      .replace(/-/g, "")
      .slice(0, byteLength * 2);
  }
  return Math.random()
    .toString(16)
    .slice(2, 2 + byteLength * 2)
    .padEnd(byteLength * 2, "0");
}

export class StaticApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function validateStaticCoordsAndPhoto(body?: Record<string, unknown>): {
  lat: number;
  lng: number;
  accuracy: number;
  photoDataUrl: string;
} {
  const rawLat = Number(body?.lat);
  const rawLng = Number(body?.lng);
  if (
    !Number.isFinite(rawLat) ||
    !Number.isFinite(rawLng) ||
    rawLat < -90 ||
    rawLat > 90 ||
    rawLng < -180 ||
    rawLng > 180
  ) {
    throw new StaticApiError("Koordinat GPS tidak valid.", 422);
  }
  const photoDataUrl = String(body?.photoDataUrl || "").trim();
  if (
    !photoDataUrl ||
    !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(photoDataUrl)
  ) {
    throw new StaticApiError(
      "Foto verifikasi wajib berformat gambar JPEG/PNG/WebP yang valid.",
      422,
    );
  }
  if (photoDataUrl.length > 350_000) {
    throw new StaticApiError(
      "Ukuran foto terlalu besar. Silakan ambil ulang foto.",
      422,
    );
  }
  const rawAcc = Number(body?.accuracy ?? 15);
  return {
    lat: Number(rawLat.toFixed(6)),
    lng: Number(rawLng.toFixed(6)),
    accuracy: Number.isFinite(rawAcc) ? Math.max(0, Math.round(rawAcc)) : 15,
    photoDataUrl,
  };
}

async function rtdbGet<T>(path: string): Promise<T | null> {
  const cleanPath = path.replace(/^\/+|\/+$/g, "");
  const res = await fetch(`${STATIC_RTDB_URL}/${cleanPath}.json`, {
    method: "GET",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new StaticApiError(`Gagal membaca database (${res.status}).`, 502);
  }
  return (await res.json()) as T | null;
}

async function rtdbPut(path: string, value: unknown): Promise<void> {
  const cleanPath = path.replace(/^\/+|\/+$/g, "");
  const res = await fetch(`${STATIC_RTDB_URL}/${cleanPath}.json`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
  if (!res.ok) {
    throw new StaticApiError(
      `Gagal menyimpan ke database (${res.status}).`,
      502,
    );
  }
}

async function rtdbPatch(
  path: string,
  updates: Record<string, unknown>,
): Promise<void> {
  const cleanPath = path.replace(/^\/+|\/+$/g, "");
  const url = cleanPath
    ? `${STATIC_RTDB_URL}/${cleanPath}.json`
    : `${STATIC_RTDB_URL}/.json`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    throw new StaticApiError(
      `Gagal memperbarui database (${res.status}).`,
      502,
    );
  }
}

async function rtdbDelete(path: string): Promise<void> {
  const cleanPath = path.replace(/^\/+|\/+$/g, "");
  const res = await fetch(`${STATIC_RTDB_URL}/${cleanPath}.json`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new StaticApiError(`Gagal menghapus data (${res.status}).`, 502);
  }
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeClientUser(
  raw: Record<string, unknown>,
  id: string,
): KurirUser {
  const role: UserRole = normalizeUserRole(
    typeof raw.role === "string"
      ? raw.role
      : typeof raw.peran === "string"
        ? raw.peran
        : "kurir",
  );
  const name = String(raw.name || raw.nama || "Pengguna");
  const email = String(raw.email || "");
  const phone = String(raw.phone || raw.noHp || "");
  const employeeId = String(raw.employeeId || raw.idKaryawan || id);
  const dailyRate =
    typeof raw.dailyRate === "number"
      ? raw.dailyRate
      : role === "administrator"
        ? 0
        : DEFAULT_SHIFT_DEFAULTS.dailyRate;
  const invoicingRate =
    typeof raw.invoicingRate === "number" && raw.invoicingRate >= 0
      ? raw.invoicingRate
      : null;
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
    joinDate: String(raw.joinDate || getWibDateYmd()),
    status: String(raw.status || "Aktif"),
    vehicle: String(raw.vehicle || ""),
    vehiclePlate:
      typeof raw.vehiclePlate === "string" ? raw.vehiclePlate : null,
    avatarUrl: String(raw.avatarUrl || "/logo-icon.png"),
    tarifPerJam:
      typeof raw.tarifPerJam === "number"
        ? raw.tarifPerJam
        : Math.round(dailyRate / 8),
    dailyRate,
    invoicingRate,
    statusAktif: raw.statusAktif !== false,
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
    username: typeof raw.username === "string" ? raw.username : null,
    address: typeof raw.address === "string" ? raw.address : null,
    birthDate: typeof raw.birthDate === "string" ? raw.birthDate : null,
    emergencyContact:
      raw.emergencyContact && typeof raw.emergencyContact === "object"
        ? (raw.emergencyContact as { name: string; phone: string })
        : null,
    mustChangePassword: Boolean(raw.mustChangePassword),
    deactivatedAt:
      typeof raw.deactivatedAt === "string" ? raw.deactivatedAt : null,
    profileCompletedAt:
      typeof raw.profileCompletedAt === "string"
        ? raw.profileCompletedAt
        : null,
  };
}

function normalizeClientRouteLegs(raw: unknown): RouteLegSummary[] {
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
      label: String(obj.label || "Titik Rute"),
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

function normalizeClientAttendance(
  raw: Record<string, unknown>,
  fallbackId: string,
  usersMap: Record<string, KurirUser>,
): AttendanceRecord {
  const userId = String(raw.userId || "");
  const courier = usersMap[userId];
  const date = String(raw.date || raw.tanggal || getWibDateYmd());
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
  const slaStatus =
    raw.slaStatus === "late" || raw.statusSla === "late" ? "late" : "on_time";
  const dailyRate =
    typeof raw.dailyRate === "number" && raw.dailyRate > 0
      ? raw.dailyRate
      : courier?.dailyRate || DEFAULT_SHIFT_DEFAULTS.dailyRate;
  const invoicingRate =
    typeof raw.invoicingRate === "number" && raw.invoicingRate > 0
      ? raw.invoicingRate
      : null;
  const hourlyRate =
    typeof raw.hourlyRate === "number" && raw.hourlyRate > 0
      ? raw.hourlyRate
      : courier?.tarifPerJam ||
        Math.round(dailyRate / DEFAULT_SHIFT_DEFAULTS.targetShiftHours);
  const id = String(raw.id || fallbackId);
  const routeLegs = normalizeClientRouteLegs(raw.routeLegs);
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
    tanggal: date,
    waktu: String(raw.waktu || clockOutAt || clockInAt),
    tipe: clockOutAt ? "clock_out" : "clock_in",
    shiftId: String(raw.shiftId || `shift_${date}_${userId}`),
    clockInAt,
    clockInLat,
    clockInLng,
    clockInAccuracy,
    clockInAddress: String(
      raw.clockInAddress ||
        `${clockInLat.toFixed(5)}, ${clockInLng.toFixed(5)}`,
    ),
    clockInPhoto: String(raw.clockInPhoto || raw.fotoVerifikasi || ""),
    clockOutAt,
    clockOutLat,
    clockOutLng,
    clockOutAccuracy,
    clockOutAddress: raw.clockOutAddress ? String(raw.clockOutAddress) : null,
    clockOutPhoto: raw.clockOutPhoto ? String(raw.clockOutPhoto) : null,
    fotoVerifikasi: String(
      raw.fotoVerifikasi || raw.clockOutPhoto || raw.clockInPhoto || "",
    ),
    koordinat: {
      lat: clockOutLat ?? clockInLat,
      lng: clockOutLng ?? clockInLng,
      akurasi: clockOutAccuracy ?? clockInAccuracy,
    },
    slaStatus,
    statusSla: slaStatus,
    lateMinutes: Number.isFinite(Number(raw.lateMinutes))
      ? Number(raw.lateMinutes)
      : 0,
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

function flattenClientAttendance(
  raw: Record<string, unknown> | null | undefined,
  usersMap: Record<string, KurirUser>,
): AttendanceRecord[] {
  if (!raw || typeof raw !== "object") return [];
  const dedup = new Map<string, AttendanceRecord>();
  for (const [key, val] of Object.entries(raw)) {
    if (!val || typeof val !== "object") continue;
    const obj = val as Record<string, unknown>;
    if (typeof obj.userId === "string" && typeof obj.clockInAt === "string") {
      const rec = normalizeClientAttendance(obj, key, usersMap);
      dedup.set(rec.id, rec);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
      for (const [nestedId, nestedVal] of Object.entries(obj)) {
        if (!nestedVal || typeof nestedVal !== "object") continue;
        const recObj = nestedVal as Record<string, unknown>;
        if (typeof recObj.userId !== "string") continue;
        const rec = normalizeClientAttendance(
          { date: key, ...recObj },
          nestedId,
          usersMap,
        );
        if (!dedup.has(rec.id)) dedup.set(rec.id, rec);
      }
    }
  }
  return Array.from(dedup.values());
}

function normalizeClientCheckpointLog(
  raw: Record<string, unknown>,
  fallbackId: string,
): CheckpointLogRecord {
  const latRaw = Number(raw.lat);
  const lngRaw = Number(raw.lng);
  const lat = Number.isFinite(latRaw) ? latRaw : 0;
  const lng = Number.isFinite(lngRaw) ? lngRaw : 0;
  const date = String(raw.date || raw.tanggal || getWibDateYmd());
  const waktu = String(raw.waktu || raw.createdAt || new Date().toISOString());
  return {
    id: String(raw.id || fallbackId),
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
    prevLat:
      raw.prevLat != null && Number.isFinite(Number(raw.prevLat))
        ? Number(raw.prevLat)
        : null,
    prevLng:
      raw.prevLng != null && Number.isFinite(Number(raw.prevLng))
        ? Number(raw.prevLng)
        : null,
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

function buildClientDailySummary(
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
      if (!Number.isNaN(diffMs) && diffMs > 0) totalHours += diffMs / 3_600_000;
    } else {
      activeCount += 1;
    }
    if (r.slaStatus === "late") lateCount += 1;
    else onTimeCount += 1;
    totalCheckpoints += r.checkpointCount ?? 0;
    totalDistanceMeters += r.totalDistanceMeters ?? 0;
  }

  const total = onTimeCount + lateCount;
  return {
    date,
    activeCount,
    completedCount,
    onTimeCount,
    lateCount,
    totalHours: Number(totalHours.toFixed(2)),
    totalCheckpoints,
    totalDistanceMeters: Math.round(totalDistanceMeters),
    slaRate: total > 0 ? Math.round((onTimeCount / total) * 100) : 100,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Membaca seluruh akun real dari node `users` di Firebase RTDB.
 * Tidak pernah melakukan auto-seeding akun/data dummy ataupun menyisipkan kata sandi demo.
 */
async function loadUsers(): Promise<Record<string, KurirUser>> {
  const rawUsers =
    await rtdbGet<Record<string, Record<string, unknown>>>("users");
  const out: Record<string, KurirUser> = {};
  if (!rawUsers || typeof rawUsers !== "object") return out;
  for (const [id, raw] of Object.entries(rawUsers)) {
    if (raw && typeof raw === "object") {
      out[id] = normalizeClientUser(raw, id);
    }
  }
  return out;
}

async function getCurrentUser(): Promise<KurirUser> {
  if (typeof window === "undefined") {
    throw new StaticApiError("Sesi tidak tersedia.", 401);
  }
  const uid = window.localStorage.getItem(SESSION_STORAGE_KEY);
  if (!uid) {
    throw new StaticApiError("Sesi berakhir. Silakan login kembali.", 401);
  }
  const users = await loadUsers();
  const user = users[uid];
  if (!user || !user.statusAktif) {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    throw new StaticApiError("Sesi tidak valid.", 401);
  }
  return user;
}

function buildSettings(
  courierId: string,
  raw?: Partial<CourierWorkSettings> | null,
): CourierWorkSettings {
  return {
    courierId,
    workDays:
      Array.isArray(raw?.workDays) && raw.workDays.length > 0
        ? raw.workDays
        : [1, 2, 3, 4, 5, 6],
    defaultStartTime: raw?.defaultStartTime || DEFAULT_SHIFT_DEFAULTS.startTime,
    defaultEndTime: raw?.defaultEndTime || DEFAULT_SHIFT_DEFAULTS.endTime,
    lateToleranceMinutes:
      raw?.lateToleranceMinutes !== undefined ? raw.lateToleranceMinutes : null,
    shiftProfileId: raw?.shiftProfileId ?? null,
    shiftProfileName: raw?.shiftProfileName ?? null,
    workLocationProfileId:
      raw?.workLocationProfileId ??
      (raw?.workLocation ? null : ALL_AREA_WORK_LOCATION_PROFILE_ID),
    workLocationProfileName:
      raw?.workLocationProfileName ?? (raw?.workLocation ? null : "All Area"),
    workLocation: raw?.workLocation ?? null,
    checkpoints: Array.isArray(raw?.checkpoints) ? raw.checkpoints : [],
    checkpointAreaProfileIds: Array.isArray(raw?.checkpointAreaProfileIds)
      ? Array.from(
          new Set(
            raw.checkpointAreaProfileIds.filter(
              (id): id is string =>
                typeof id === "string" && id.trim().length > 0,
            ),
          ),
        )
      : [],
    updatedBy: raw?.updatedBy || "system",
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
}

function flattenSchedules(
  raw: Record<string, unknown> | null | undefined,
): ShiftScheduleRecord[] {
  if (!raw || typeof raw !== "object") return [];
  const out: ShiftScheduleRecord[] = [];
  for (const [key, val] of Object.entries(raw)) {
    if (!val || typeof val !== "object") continue;
    const obj = val as Record<string, unknown>;
    if (typeof obj.courierId === "string" && typeof obj.date === "string") {
      out.push(obj as unknown as ShiftScheduleRecord);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
      for (const nestedVal of Object.values(obj)) {
        if (nestedVal && typeof nestedVal === "object") {
          const item = nestedVal as Record<string, unknown>;
          if (typeof item.courierId === "string") {
            out.push({
              date: key,
              ...item,
            } as unknown as ShiftScheduleRecord);
          }
        }
      }
    }
  }
  return out;
}

function flattenLeaves(
  raw: Record<string, unknown> | null | undefined,
  usersMap: Record<string, KurirUser>,
): LeaveItem[] {
  if (!raw || typeof raw !== "object") return [];
  const out: LeaveItem[] = [];
  const pushItem = (item: Record<string, unknown>, fallbackId: string) => {
    const cid = String(item.courierId || "");
    const u = usersMap[cid];
    out.push({
      id: String(item.id || fallbackId),
      courierId: cid,
      courierName: String(item.courierName || u?.name || "Kurir"),
      employeeId: String(item.employeeId || u?.employeeId || "-"),
      area: String(item.area || u?.area || "-"),
      startDate: String(item.startDate || ""),
      endDate: String(item.endDate || ""),
      type: (item.type as LeaveItem["type"]) || "izin",
      reason: String(item.reason || ""),
      status: (item.status as LeaveItem["status"]) || "pending",
      reviewedBy: item.reviewedBy ? String(item.reviewedBy) : null,
      reviewedAt: item.reviewedAt ? String(item.reviewedAt) : null,
      reviewNote: item.reviewNote ? String(item.reviewNote) : null,
      createdAt: String(item.createdAt || new Date().toISOString()),
      updatedAt: String(item.updatedAt || new Date().toISOString()),
    });
  };
  for (const [key, val] of Object.entries(raw)) {
    if (!val || typeof val !== "object") continue;
    const obj = val as Record<string, unknown>;
    if (
      typeof obj.courierId === "string" &&
      typeof obj.startDate === "string"
    ) {
      pushItem(obj, key);
    } else {
      for (const [nestedId, nestedVal] of Object.entries(obj)) {
        if (nestedVal && typeof nestedVal === "object") {
          const item = nestedVal as Record<string, unknown>;
          if (typeof item.startDate === "string") {
            pushItem({ courierId: key, ...item }, nestedId);
          }
        }
      }
    }
  }
  return out;
}

export async function handleStaticApiRequest<T>(
  rawPath: string,
  method: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const [pathOnly, qs = ""] = rawPath.split("?");
  const params = new URLSearchParams(qs);

  if (pathOnly === "/api/kurir/health") {
    return {
      ok: true,
      service: "KurirTracker Firebase RTDB Static",
      storageMode: "firebase-rtdb",
      rtdbNodes: [
        "users",
        "attendance",
        "activeShifts",
        "dailySummary",
        "checkpointLogs",
        "invoices",
      ],
    } as T;
  }

  // Auth endpoints
  if (pathOnly === "/api/kurir/auth/login" && method === "POST") {
    const identifier = String(body?.identifier || "")
      .trim()
      .toLowerCase();
    const password = String(body?.password || "");
    if (!identifier || !password) {
      throw new StaticApiError(
        "Username/Email dan kata sandi wajib diisi.",
        400,
      );
    }
    const users = await loadUsers();
    const matched = Object.values(users).find(
      (u) =>
        u.email.toLowerCase() === identifier ||
        (u.username && u.username.toLowerCase() === identifier),
    );
    if (!matched) {
      throw new StaticApiError("Username, email, atau kata sandi salah.", 401);
    }
    if (!matched.statusAktif) {
      throw new StaticApiError(
        "Akun Anda dinonaktifkan oleh Administrator.",
        403,
      );
    }

    const cred = await rtdbGet<{ sha256?: string }>(
      `clientCredentials/${matched.id}`,
    );
    if (!cred?.sha256) {
      throw new StaticApiError(
        "Kredensial akun belum dikonfigurasi. Hubungi Administrator.",
        401,
      );
    }
    const inputHash = await sha256Hex(password);
    if (cred.sha256 !== inputHash) {
      throw new StaticApiError("Username, email, atau kata sandi salah.", 401);
    }

    window.localStorage.setItem(SESSION_STORAGE_KEY, matched.id);
    return {
      user: sanitizeUserForActor(matched),
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    } as T;
  }

  if (pathOnly === "/api/kurir/auth/logout" && method === "POST") {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    return { ok: true } as T;
  }

  if (pathOnly === "/api/kurir/auth/me" && method === "GET") {
    const user = await getCurrentUser();
    return { user: sanitizeUserForActor(user) } as T;
  }

  if (pathOnly === "/api/kurir/auth/register" && method === "POST") {
    const users = await loadUsers();
    const email = String(body?.email || "")
      .trim()
      .toLowerCase();
    const phone = String(body?.phone || "").trim();
    const username = String(body?.username || "")
      .trim()
      .toLowerCase();
    const password = String(body?.password || "");
    if (!email || !phone || !username || password.length < 6) {
      throw new StaticApiError(
        "Lengkapi seluruh data pendaftaran dengan benar.",
        400,
      );
    }
    if (Object.values(users).some((u) => u.email.toLowerCase() === email)) {
      throw new StaticApiError("Email sudah terdaftar.", 409);
    }
    if (
      Object.values(users).some((u) => u.username?.toLowerCase() === username)
    ) {
      throw new StaticApiError("Username sudah terdaftar.", 409);
    }

    const nowIso = new Date().toISOString();
    const count = Object.values(users).filter((u) => u.role === "kurir").length;
    const id = `u-kurir-${Date.now().toString(36)}-${randomHexSuffix(3)}`;
    const employeeId = `KRR-${String(count + 101).padStart(3, "0")}`;
    const fullName =
      [body?.firstName, body?.middleName, body?.lastName]
        .map((v) => (typeof v === "string" ? v.trim() : ""))
        .filter(Boolean)
        .join(" ") || String(body?.name || username);

    const newUser: KurirUser = {
      id,
      employeeId,
      name: fullName,
      firstName: typeof body?.firstName === "string" ? body.firstName : null,
      middleName: typeof body?.middleName === "string" ? body.middleName : null,
      lastName: typeof body?.lastName === "string" ? body.lastName : null,
      username,
      email,
      phone,
      role: "kurir",
      position: "Kurir Pengiriman",
      area: String(body?.area || "Area Operasional"),
      joinDate: getWibDateYmd(),
      status: "Aktif",
      statusAktif: true,
      vehicle: String(body?.vehicle || ""),
      vehiclePlate:
        typeof body?.vehiclePlate === "string" ? body.vehiclePlate : null,
      address: typeof body?.address === "string" ? body.address : null,
      birthDate: typeof body?.birthDate === "string" ? body.birthDate : null,
      emergencyContact:
        (body?.emergencyContact as { name: string; phone: string } | null) ??
        null,
      avatarUrl: "/logo-icon.png",
      tarifPerJam: 18750,
      dailyRate: 150000,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const hash = await sha256Hex(password);
    await rtdbPatch("", {
      [`users/${id}`]: newUser,
      [`clientCredentials/${id}`]: { sha256: hash, updatedAt: nowIso },
    });
    window.localStorage.setItem(SESSION_STORAGE_KEY, id);
    return { user: newUser } as T;
  }

  if (pathOnly === "/api/kurir/auth/forgot-password" && method === "POST") {
    return {
      message:
        "Jika akun ditemukan, instruksi reset password telah disiapkan. Hubungi Administrator jika butuh reset cepat.",
    } as T;
  }

  // Authenticated routes below
  const actor = await getCurrentUser();
  const isAdmin = isOwnerRole(actor.role);

  if (pathOnly === "/api/kurir/profile" && method === "PATCH") {
    const users = await loadUsers();
    const nextEmail =
      typeof body?.email === "string"
        ? body.email.trim().toLowerCase()
        : actor.email;
    const nextUsername =
      typeof body?.username === "string"
        ? body.username.trim().toLowerCase()
        : actor.username;

    if (
      nextEmail !== actor.email.toLowerCase() &&
      Object.values(users).some(
        (u) => u.id !== actor.id && u.email.toLowerCase() === nextEmail,
      )
    ) {
      throw new StaticApiError("Email sudah digunakan akun lain.", 409);
    }
    if (
      nextUsername &&
      nextUsername !== actor.username?.toLowerCase() &&
      Object.values(users).some(
        (u) => u.id !== actor.id && u.username?.toLowerCase() === nextUsername,
      )
    ) {
      throw new StaticApiError("Username sudah digunakan akun lain.", 409);
    }

    const updated: KurirUser = {
      ...actor,
      name: typeof body?.name === "string" ? body.name.trim() : actor.name,
      username: nextUsername ?? actor.username ?? null,
      email: nextEmail,
      phone: typeof body?.phone === "string" ? body.phone.trim() : actor.phone,
      vehicle:
        typeof body?.vehicle === "string" ? body.vehicle.trim() : actor.vehicle,
      vehiclePlate:
        body?.vehiclePlate !== undefined
          ? (body.vehiclePlate as string | null)
          : (actor.vehiclePlate ?? null),
      address:
        body?.address !== undefined
          ? (body.address as string | null)
          : (actor.address ?? null),
      birthDate:
        body?.birthDate !== undefined
          ? (body.birthDate as string | null)
          : (actor.birthDate ?? null),
      emergencyContact:
        body?.emergencyContact !== undefined
          ? (body.emergencyContact as { name: string; phone: string } | null)
          : (actor.emergencyContact ?? null),
      avatarUrl:
        typeof body?.avatarUrl === "string" ? body.avatarUrl : actor.avatarUrl,
      updatedAt: new Date().toISOString(),
    };

    await rtdbPut(`users/${actor.id}`, updated);
    return {
      user: sanitizeUserForActor(updated),
      completenessPct: computeProfileCompletenessPct(updated),
    } as T;
  }

  if (pathOnly === "/api/kurir/profile/change-password" && method === "POST") {
    const currentPassword = String(body?.currentPassword || "");
    const newPassword = String(body?.newPassword || "");
    if (newPassword.length < 6) {
      throw new StaticApiError("Kata sandi baru minimal 6 karakter.", 422);
    }
    const cred = await rtdbGet<{ sha256?: string }>(
      `clientCredentials/${actor.id}`,
    );
    const curHash = await sha256Hex(currentPassword);
    if (!cred?.sha256 || cred.sha256 !== curHash) {
      throw new StaticApiError("Kata sandi saat ini salah.", 400);
    }
    await rtdbPut(`clientCredentials/${actor.id}`, {
      sha256: await sha256Hex(newPassword),
      updatedAt: new Date().toISOString(),
    });
    return { ok: true } as T;
  }

  // Attendance list
  if (pathOnly === "/api/kurir/attendance" && method === "GET") {
    const [rawAtt, allUsers] = await Promise.all([
      rtdbGet<Record<string, unknown>>("attendance"),
      loadUsers(),
    ]);
    const serverDate = getWibDateYmd();
    const startDate = params.get("startDate") || "";
    const endDate = params.get("endDate") || "";
    const courierFilter = params.get("courierId") || "";
    const activity = params.get("activity") || "all";
    const stripPhotos = params.get("includePhotos") === "false";

    const allNormalized = flattenClientAttendance(rawAtt, allUsers)
      .filter((r) =>
        isAdmin
          ? !courierFilter ||
            courierFilter === "all" ||
            r.userId === courierFilter
          : r.userId === actor.id,
      )
      .sort((a, b) => (b.clockInAt || "").localeCompare(a.clockInAt || ""));

    const rawCurrentShift = !isAdmin
      ? allNormalized.find((r) => isActiveOpenShiftOnWibDate(r, serverDate)) ||
        allNormalized.find((r) => isShiftOnWibDate(r, serverDate)) ||
        null
      : null;

    const dateScoped = allNormalized.filter((r) => {
      if (!isAdmin && isActiveOpenShiftOnWibDate(r, serverDate)) return true;
      if (startDate && r.date < startDate) return false;
      if (endDate && r.date > endDate) return false;
      return true;
    });

    let filtered = dateScoped;
    if (activity === "clock_in") {
      filtered = filtered.filter((r) => Boolean(r.clockInAt) && !r.clockOutAt);
    } else if (activity === "clock_out") {
      filtered = filtered.filter((r) => Boolean(r.clockOutAt));
    }

    const byDate = new Map<string, AttendanceRecord[]>();
    for (const r of dateScoped) {
      const list = byDate.get(r.date) || [];
      list.push(r);
      byDate.set(r.date, list);
    }
    const dailySummary: Record<string, DailySummaryRecord> = {};
    const dailySummaryByUser: Record<
      string,
      Record<string, DailyUserSummaryRecord>
    > = {};
    for (const [d, list] of byDate.entries()) {
      dailySummary[d] = buildClientDailySummary(d, list);
      dailySummaryByUser[d] = {};
    }

    return {
      records: filtered.map((r) =>
        enrichAttendanceRecord(r, allUsers, stripPhotos, serverDate, isAdmin),
      ),
      dailySummary,
      dailySummaryByUser,
      serverDate,
      currentShift: rawCurrentShift
        ? enrichAttendanceRecord(
            rawCurrentShift,
            allUsers,
            stripPhotos,
            serverDate,
            isAdmin,
          )
        : null,
    } as T;
  }

  // Attendance single detail (O(1) lookup + fallback legacy nested)
  if (
    pathOnly.startsWith("/api/kurir/attendance/") &&
    !pathOnly.endsWith("/clock-in") &&
    !pathOnly.endsWith("/clock-out") &&
    method === "GET"
  ) {
    const attId = decodeURIComponent(pathOnly.split("/")[4] || "");
    const [directRaw, allUsers, rawLogs] = await Promise.all([
      rtdbGet<Record<string, unknown>>(`attendance/${attId}`),
      loadUsers(),
      rtdbGet<Record<string, Record<string, unknown>>>("checkpointLogs"),
    ]);
    let record: AttendanceRecord | null = null;
    if (
      directRaw &&
      typeof directRaw === "object" &&
      typeof directRaw.userId === "string"
    ) {
      record = normalizeClientAttendance(directRaw, attId, allUsers);
    } else {
      const rawAllAtt = await rtdbGet<Record<string, unknown>>("attendance");
      record =
        flattenClientAttendance(rawAllAtt, allUsers).find(
          (r) => r.id === attId,
        ) || null;
    }
    if (!record) {
      throw new StaticApiError("Catatan absensi tidak ditemukan.", 404);
    }
    if (!isAdmin && record.userId !== actor.id) {
      throw new StaticApiError("Akses ditolak.", 403);
    }
    const rawSettings = await rtdbGet<Partial<CourierWorkSettings>>(
      `courierSettings/${record.userId}`,
    );
    const settings = buildSettings(record.userId, rawSettings);
    const courier = allUsers[record.userId] || null;
    const checkpoints = Object.entries(rawLogs || {})
      .filter(([, v]) => v && typeof v === "object")
      .map(([k, v]) => normalizeClientCheckpointLog(v, k))
      .filter((cp) => checkpointBelongsToShift(cp, record))
      .sort(
        (a, b) =>
          (a.sequence ?? 0) - (b.sequence ?? 0) ||
          a.waktu.localeCompare(b.waktu),
      );
    return {
      record: enrichAttendanceRecord(
        record,
        allUsers,
        false,
        undefined,
        isAdmin,
      ),
      checkpoints,
      courier: courier
        ? {
            id: courier.id,
            name: courier.name,
            employeeId: courier.employeeId,
            area: courier.area,
            phone: courier.phone,
            avatarUrl: courier.avatarUrl,
          }
        : null,
      settings: {
        workLocation: settings.workLocation,
        checkpoints: settings.checkpoints,
      },
      locationVerification: {
        clockIn: {
          status: record.locationStatus ?? "unconfigured",
          checkpointId: record.checkpointId ?? null,
          checkpointName: record.checkpointName ?? null,
          distanceMeters: record.clockInDistanceMeters ?? null,
          radiusMeters: record.checkpointRadiusMeters ?? null,
          lat: record.clockInLat,
          lng: record.clockInLng,
          accuracy: record.clockInAccuracy,
          address: record.clockInAddress,
          note: record.locationNote ?? null,
        },
        clockOut: record.clockOutAt
          ? {
              status: record.clockOutLocationStatus ?? "unconfigured",
              checkpointId: record.clockOutCheckpointId ?? null,
              checkpointName: record.clockOutCheckpointName ?? null,
              distanceMeters: record.clockOutDistanceMeters ?? null,
              radiusMeters: record.clockOutCheckpointRadiusMeters ?? null,
              lat: record.clockOutLat,
              lng: record.clockOutLng,
              accuracy: record.clockOutAccuracy,
              address: record.clockOutAddress,
            }
          : null,
      },
    } as T;
  }

  // Clock-In / Clock-Out
  if (
    (pathOnly === "/api/kurir/attendance/clock-in" ||
      pathOnly === "/api/kurir/attendance/clock-out") &&
    method === "POST"
  ) {
    const isOut = pathOnly.endsWith("clock-out");
    const { lat, lng, accuracy, photoDataUrl } =
      validateStaticCoordsAndPhoto(body);
    const today = getWibDateYmd();
    const [rawSettings, rawAtt, rawLogs, allUsers, rawTodaySchedules] =
      await Promise.all([
        rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${actor.id}`),
        rtdbGet<Record<string, unknown>>("attendance"),
        rtdbGet<Record<string, Record<string, unknown>>>("checkpointLogs"),
        loadUsers(),
        !isOut
          ? rtdbGet<Record<string, unknown>>(`shiftSchedules/${today}`)
          : Promise.resolve(null),
      ]);
    const settings = buildSettings(actor.id, rawSettings);
    const [isAllAreaMode, shiftProfile] = await Promise.all([
      resolveAllAreaMode(settings, (profileId) =>
        rtdbGet<WorkLocationProfileRecord>(`workLocationProfiles/${profileId}`),
      ),
      settings.shiftProfileId
        ? rtdbGet<ShiftProfileRecord>(
            `shiftProfiles/${settings.shiftProfileId}`,
          )
        : Promise.resolve(null),
    ]);
    const locCheck = verifyAttendanceLocation({
      lat,
      lng,
      accuracy,
      purpose: isOut ? "clock-out" : "clock-in",
      checkpoints: settings.checkpoints,
      shiftLocations: shiftProfile?.locations ?? [],
      workLocation: settings.workLocation,
      allArea: isAllAreaMode,
    });

    if (locCheck.locationStatus === "outside_radius") {
      throw new StaticApiError(
        locCheck.reason || "Lokasi Anda berada di luar area penempatan kerja.",
        422,
      );
    }
    if (locCheck.locationStatus === "location_unavailable") {
      throw new StaticApiError(
        locCheck.reason || "Lokasi GPS tidak akurat / tidak tersedia.",
        422,
      );
    }

    const nowIso = new Date().toISOString();
    const myRecords = flattenClientAttendance(rawAtt, allUsers)
      .filter((r) => r.userId === actor.id)
      .sort((a, b) => (b.clockInAt || "").localeCompare(a.clockInAt || ""));

    if (!isOut) {
      const open = myRecords.find((r) => isActiveOpenShiftOnWibDate(r, today));
      if (open) {
        throw new StaticApiError("Anda masih memiliki shift aktif.", 409);
      }

      const activeSchedule = Object.values(rawTodaySchedules || {}).find(
        (s) =>
          s &&
          typeof s === "object" &&
          (s as ShiftScheduleRecord).courierId === actor.id &&
          (s as ShiftScheduleRecord).status !== "cancelled",
      ) as ShiftScheduleRecord | undefined;

      const effectiveStartTime =
        activeSchedule?.startTime ||
        settings.defaultStartTime ||
        DEFAULT_SHIFT_DEFAULTS.startTime;
      const effectiveTolerance =
        typeof activeSchedule?.toleranceMinutes === "number"
          ? activeSchedule.toleranceMinutes
          : (settings.lateToleranceMinutes ??
            DEFAULT_SHIFT_DEFAULTS.lateToleranceMinutes);
      const deadlineMin =
        parseHmToMinutes(effectiveStartTime) + effectiveTolerance;
      const clockInMin = getWibMinutesFromIso(nowIso);
      const isLate = clockInMin > deadlineMin;
      const slaStatus = isLate ? "late" : "on_time";
      const lateMinutes = Math.max(0, clockInMin - deadlineMin);
      const address = String(
        body?.addressLabel ||
          locCheck.checkpointName ||
          actor.area ||
          `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      );

      const idSuffix = randomHexSuffix(3);
      const attId = `att_${Date.now()}_${idSuffix}`;
      const shiftId = `shift_${today}_${actor.id}_${idSuffix}`;
      const routeLegs: RouteLegSummary[] = [
        {
          type: "clock_in",
          sequence: 0,
          checkpointLogId: null,
          label: address,
          time: nowIso,
          lat,
          lng,
          distanceFromPrevMeters: 0,
          cumulativeDistanceMeters: 0,
          distanceMethod: "origin",
        },
      ];

      const rec: AttendanceRecord = {
        id: attId,
        userId: actor.id,
        courierName: actor.name,
        employeeId: actor.employeeId,
        date: today,
        tanggal: today,
        waktu: nowIso,
        tipe: "clock_in",
        shiftId,
        koordinat: { lat, lng, akurasi: accuracy },
        statusSla: slaStatus,
        hourlyRate:
          actor.tarifPerJam ||
          Math.round(
            DEFAULT_SHIFT_DEFAULTS.dailyRate /
              DEFAULT_SHIFT_DEFAULTS.targetShiftHours,
          ),
        dailyRate: actor.dailyRate || DEFAULT_SHIFT_DEFAULTS.dailyRate,
        invoicingRate: actor.invoicingRate ?? null,
        clockInAt: nowIso,
        clockInLat: lat,
        clockInLng: lng,
        clockInAccuracy: accuracy,
        clockInAddress: address,
        clockInPhoto: photoDataUrl,
        clockOutAt: null,
        clockOutLat: null,
        clockOutLng: null,
        clockOutAccuracy: null,
        clockOutAddress: null,
        clockOutPhoto: null,
        slaStatus,
        lateMinutes,
        locationNote:
          typeof body?.locationNote === "string" ? body.locationNote : null,
        checkpointId: locCheck.checkpointId,
        checkpointName: locCheck.checkpointName,
        clockInDistanceMeters: locCheck.distanceMeters,
        checkpointRadiusMeters: locCheck.checkpointRadiusMeters,
        locationStatus: locCheck.locationStatus,
        checkpointCount: 0,
        returnLegDistanceMeters: 0,
        returnLegMethod: null,
        totalDistanceMeters: 0,
        routeLegs,
      };

      const activeShift: ActiveShiftRecord = {
        shiftId,
        userId: actor.id,
        status: "working",
        recordId: attId,
        date: today,
        clockInAt: nowIso,
        clockOutAt: null,
        attendanceMasukId: attId,
        attendanceKeluarId: null,
        totalMenit: 0,
        statusSla: slaStatus,
        slaStatus,
        lastLat: lat,
        lastLng: lng,
        lastAddress: address,
        updatedAt: nowIso,
      };

      await rtdbPatch("", {
        [`attendance/${attId}`]: rec,
        [`activeShifts/${today}/${actor.id}`]: activeShift,
      });

      return {
        record: enrichAttendanceRecord(rec, allUsers, false, today, isAdmin),
      } as T;
    } else {
      const open = myRecords.find((r) => isActiveOpenShiftOnWibDate(r, today));
      if (!open) {
        throw new StaticApiError("Tidak ada shift aktif untuk Clock-Out.", 409);
      }

      const address = String(
        body?.addressLabel ||
          locCheck.checkpointName ||
          actor.area ||
          `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      );

      // Hitung segmen penutup dari checkpoint terakhir (atau Clock-In) -> Clock-Out
      const shiftCheckpoints = Object.entries(rawLogs || {})
        .filter(([, v]) => v && typeof v === "object")
        .map(([k, v]) => normalizeClientCheckpointLog(v, k))
        .filter(
          (cp) => cp.userId === actor.id && checkpointBelongsToShift(cp, open),
        );

      const closedRoute = await closeRouteWithClockOut({
        openShift: open,
        shiftCheckpoints,
        clockOut: { lat, lng, address, nowIso },
      });
      const totalDistanceMeters = closedRoute.totalDistanceMeters;

      const totalMenit = Math.max(
        0,
        Math.round(
          (new Date(nowIso).getTime() - new Date(open.clockInAt).getTime()) /
            60000,
        ),
      );

      const updated: AttendanceRecord = {
        ...open,
        clockOutAt: nowIso,
        clockOutLat: lat,
        clockOutLng: lng,
        clockOutAccuracy: accuracy,
        clockOutAddress: address,
        clockOutPhoto: photoDataUrl,
        clockOutCheckpointId: locCheck.checkpointId,
        clockOutCheckpointName: locCheck.checkpointName,
        clockOutDistanceMeters: locCheck.distanceMeters,
        clockOutCheckpointRadiusMeters: locCheck.checkpointRadiusMeters,
        clockOutLocationStatus: locCheck.locationStatus,
        locationNote:
          typeof body?.locationNote === "string" && body.locationNote.trim()
            ? body.locationNote.trim()
            : (open.locationNote ?? null),
        waktu: nowIso,
        tipe: "clock_out",
        koordinat: { lat, lng, akurasi: accuracy },
        checkpointCount: closedRoute.checkpointCount,
        returnLegDistanceMeters: closedRoute.returnLegDistanceMeters,
        returnLegMethod: closedRoute.returnLegMethod,
        totalDistanceMeters,
        routeLegs: closedRoute.routeLegs,
      };

      const activeShift: ActiveShiftRecord = {
        shiftId: updated.shiftId,
        userId: actor.id,
        status: "completed",
        recordId: updated.id,
        date: updated.date,
        clockInAt: updated.clockInAt,
        clockOutAt: nowIso,
        attendanceMasukId: updated.id,
        attendanceKeluarId: updated.id,
        totalMenit,
        statusSla: updated.slaStatus,
        slaStatus: updated.slaStatus,
        lastLat: lat,
        lastLng: lng,
        lastAddress: address,
        updatedAt: nowIso,
      };

      await rtdbPatch("", {
        [`attendance/${open.id}`]: updated,
        [`activeShifts/${updated.date}/${actor.id}`]: activeShift,
      });

      return {
        record: enrichAttendanceRecord(
          updated,
          allUsers,
          false,
          today,
          isAdmin,
        ),
      } as T;
    }
  }

  // Checkpoints (wajib Clock-In + rantai jarak OSRM/Haversine)
  if (pathOnly === "/api/kurir/checkpoints") {
    const rawLogs =
      (await rtdbGet<Record<string, Record<string, unknown>>>(
        "checkpointLogs",
      )) || {};
    if (method === "GET") {
      const courierFilter = params.get("courierId") || "";
      const dateFilter = params.get("date") || "";
      const startDate = params.get("startDate") || "";
      const endDate = params.get("endDate") || "";
      const attendanceIdFilter = params.get("attendanceId") || "";
      const records = Object.entries(rawLogs)
        .filter(([, l]) => l && typeof l === "object")
        .map(([k, l]) => normalizeClientCheckpointLog(l, k))
        .filter((l) =>
          isAdmin
            ? !courierFilter ||
              courierFilter === "all" ||
              l.userId === courierFilter
            : l.userId === actor.id,
        )
        .filter((l) => !dateFilter || l.date === dateFilter)
        .filter(
          (l) =>
            (!startDate || l.date >= startDate) &&
            (!endDate || l.date <= endDate),
        )
        .filter(
          (l) => !attendanceIdFilter || l.attendanceId === attendanceIdFilter,
        )
        .sort((a, b) =>
          (b.waktu || b.createdAt).localeCompare(a.waktu || a.createdAt),
        );
      return { records } as T;
    }
    if (method === "POST") {
      const { lat, lng, accuracy, photoDataUrl } =
        validateStaticCoordsAndPhoto(body);
      const [rawAtt, allUsers] = await Promise.all([
        rtdbGet<Record<string, unknown>>("attendance"),
        loadUsers(),
      ]);
      const today = getWibDateYmd();
      const myAtt = flattenClientAttendance(rawAtt, allUsers)
        .filter((r) => r.userId === actor.id)
        .sort((a, b) => (b.clockInAt || "").localeCompare(a.clockInAt || ""));
      const openShift = myAtt.find((r) => isActiveOpenShiftOnWibDate(r, today));
      if (!openShift) {
        throw new StaticApiError(
          "Anda harus melakukan Clock-In terlebih dahulu sebelum merekam Checkpoint.",
          409,
        );
      }
      const locationLabel =
        typeof body?.locationLabel === "string"
          ? body.locationLabel.trim()
          : "";
      if (!locationLabel) {
        throw new StaticApiError("Lokasi Checkpoint wajib diisi.", 422);
      }
      if (locationLabel.length > 120) {
        throw new StaticApiError(
          "Lokasi Checkpoint maksimal 120 karakter.",
          422,
        );
      }

      const rawSettings = await rtdbGet<Partial<CourierWorkSettings>>(
        `courierSettings/${actor.id}`,
      );
      const settings = buildSettings(actor.id, rawSettings);
      const areaIds = settings.checkpointAreaProfileIds ?? [];
      if (areaIds.length > 0) {
        const rawAreas =
          (await rtdbGet<Record<string, CheckpointAreaProfileRecord>>(
            "checkpointAreaProfiles",
          )) || {};
        const assignedProfiles = areaIds
          .map((pid) =>
            pid === ALL_AREA_CHECKPOINT_PROFILE_ID
              ? rawAreas[pid] || DEFAULT_ALL_AREA_CHECKPOINT_PROFILE
              : rawAreas[pid],
          )
          .filter((p): p is CheckpointAreaProfileRecord => Boolean(p && p.id));
        const areaCheck = verifyCheckpointAreaLocation({
          lat,
          lng,
          accuracy,
          areaProfiles: assignedProfiles,
        });
        if (!areaCheck.allowed) {
          throw new StaticApiError(areaCheck.reason, 422);
        }
      }

      const nowIso = new Date().toISOString();
      const id = `chk_${Date.now()}_${randomHexSuffix(3)}`;

      const shiftCps = Object.entries(rawLogs)
        .filter(([, l]) => l && typeof l === "object")
        .map(([k, l]) => normalizeClientCheckpointLog(l, k))
        .filter(
          (cp) =>
            cp.userId === actor.id && checkpointBelongsToShift(cp, openShift),
        );

      const {
        record,
        checkpointCount: sequence,
        totalDistanceMeters: cumulativeDistanceMeters,
        routeLegs: nextLegs,
      } = await appendCheckpointToRoute({
        openShift,
        existingCheckpoints: shiftCps,
        checkpoint: {
          id,
          userId: actor.id,
          courierName: actor.name,
          employeeId: actor.employeeId,
          lat,
          lng,
          accuracy,
          locationLabel,
          note:
            typeof body?.note === "string" && body.note.trim()
              ? body.note.trim()
              : null,
          photoDataUrl,
          nowIso,
          date: openShift.date,
        },
      });

      await rtdbPatch("", {
        [`checkpointLogs/${id}`]: record,
        [`attendance/${openShift.id}/checkpointCount`]: sequence,
        [`attendance/${openShift.id}/totalDistanceMeters`]:
          cumulativeDistanceMeters,
        [`attendance/${openShift.id}/routeLegs`]: nextLegs,
        [`activeShifts/${openShift.date}/${actor.id}/lastLat`]: lat,
        [`activeShifts/${openShift.date}/${actor.id}/lastLng`]: lng,
        [`activeShifts/${openShift.date}/${actor.id}/lastAddress`]:
          locationLabel,
        [`activeShifts/${openShift.date}/${actor.id}/updatedAt`]: nowIso,
      });

      return { record } as T;
    }
  }

  if (pathOnly.startsWith("/api/kurir/checkpoints/") && method === "DELETE") {
    const checkpointId = decodeURIComponent(pathOnly.split("/")[4] || "");
    if (!hasPermission(actor.role, "checkpoints", "delete-own")) {
      throw new StaticApiError(
        "Akses ditolak. Hanya kurir yang diizinkan menghapus checkpoint.",
        403,
      );
    }
    if (!/^[a-zA-Z0-9_-]{3,128}$/.test(checkpointId)) {
      throw new StaticApiError("ID checkpoint tidak valid.", 422);
    }
    const rawTarget = await rtdbGet<Record<string, unknown>>(
      `checkpointLogs/${checkpointId}`,
    );
    if (!rawTarget || typeof rawTarget !== "object") {
      throw new StaticApiError("Checkpoint tidak ditemukan.", 404);
    }
    const target = normalizeClientCheckpointLog(rawTarget, checkpointId);
    if (target.userId !== actor.id) {
      throw new StaticApiError(
        "Akses ditolak. Anda hanya dapat menghapus checkpoint milik Anda sendiri.",
        403,
      );
    }

    const [rawAtt, rawLogs, allUsers] = await Promise.all([
      rtdbGet<Record<string, unknown>>("attendance"),
      rtdbGet<Record<string, Record<string, unknown>>>("checkpointLogs"),
      loadUsers(),
    ]);
    const today = getWibDateYmd();
    const myAtt = flattenClientAttendance(rawAtt, allUsers).filter(
      (r) => r.userId === actor.id,
    );
    const shift =
      myAtt.find((r) => checkpointBelongsToShift(target, r)) || null;
    const isNested =
      Boolean(shift && rawAtt && typeof rawAtt === "object") &&
      Boolean(
        shift &&
        rawAtt![shift.date] &&
        typeof rawAtt![shift.date] === "object" &&
        (rawAtt![shift.date] as Record<string, unknown>)[shift.id],
      );
    const attendancePath = shift
      ? isNested
        ? `attendance/${shift.date}/${shift.id}`
        : `attendance/${shift.id}`
      : null;

    const updates: Record<string, unknown> = {
      [`checkpointLogs/${checkpointId}`]: null,
    };
    let updatedShift: AttendanceRecord | null = null;

    if (shift && attendancePath) {
      const originalShiftLogs = Object.entries(rawLogs || {})
        .filter(([, l]) => l && typeof l === "object")
        .map(([k, l]) => normalizeClientCheckpointLog(l, k))
        .filter(
          (cp) => cp.userId === actor.id && checkpointBelongsToShift(cp, shift),
        );

      const rebuilt = await rebuildRouteAfterCheckpointChange({
        shift,
        originalCheckpoints: originalShiftLogs,
        deletedCheckpointId: checkpointId,
      });
      updatedShift = rebuilt.updatedShift;

      for (const updatedCp of rebuilt.changedCheckpoints) {
        updates[`checkpointLogs/${updatedCp.id}`] = updatedCp;
      }

      updates[`${attendancePath}/checkpointCount`] =
        updatedShift.checkpointCount;
      updates[`${attendancePath}/returnLegDistanceMeters`] =
        updatedShift.returnLegDistanceMeters;
      updates[`${attendancePath}/returnLegMethod`] =
        updatedShift.returnLegMethod;
      updates[`${attendancePath}/totalDistanceMeters`] =
        updatedShift.totalDistanceMeters;
      updates[`${attendancePath}/routeLegs`] = updatedShift.routeLegs;

      if (isActiveOpenShiftOnWibDate(shift, today)) {
        const activeShift = await rtdbGet<ActiveShiftRecord>(
          `activeShifts/${shift.date}/${actor.id}`,
        );
        if (
          activeShift &&
          activeShift.status === "working" &&
          activeShift.recordId === shift.id
        ) {
          updates[`activeShifts/${shift.date}/${actor.id}/lastLat`] =
            rebuilt.lastRemaining
              ? rebuilt.lastRemaining.lat
              : shift.clockInLat;
          updates[`activeShifts/${shift.date}/${actor.id}/lastLng`] =
            rebuilt.lastRemaining
              ? rebuilt.lastRemaining.lng
              : shift.clockInLng;
          updates[`activeShifts/${shift.date}/${actor.id}/lastAddress`] =
            rebuilt.lastRemaining
              ? rebuilt.lastRemaining.locationLabel
              : shift.clockInAddress;
          updates[`activeShifts/${shift.date}/${actor.id}/updatedAt`] =
            new Date().toISOString();
        }
      }
    }

    await rtdbPatch("", updates);
    return {
      ok: true,
      deletedCheckpointId: checkpointId,
      attendanceId: shift?.id ?? target.attendanceId ?? null,
      updatedShift: updatedShift
        ? enrichAttendanceRecord(updatedShift, allUsers, false, today, isAdmin)
        : null,
    } as T;
  }

  // Invoices
  if (pathOnly === "/api/kurir/invoices") {
    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
    if (method === "GET") {
      const raw =
        (await rtdbGet<Record<string, InvoiceRecord>>("invoices")) || {};
      const invoices = Object.values(raw)
        .filter((i) => i && typeof i === "object")
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      return { invoices } as T;
    }
    if (method === "POST") {
      const clientName = String(body?.clientName || "").trim();
      const invoiceNumber = String(body?.invoiceNumber || "").trim();
      const startDate = String(body?.startDate || "");
      const endDate = String(body?.endDate || "");
      const courierId = String(body?.courierId || "all");
      if (clientName.length < 2 || invoiceNumber.length < 3) {
        throw new StaticApiError(
          "Nama perusahaan klien dan nomor invoice wajib diisi.",
          422,
        );
      }
      const [rawAtt, allUsers] = await Promise.all([
        rtdbGet<Record<string, unknown>>("attendance"),
        loadUsers(),
      ]);
      const matched = flattenClientAttendance(rawAtt, allUsers)
        .filter((r) => courierId === "all" || r.userId === courierId)
        .filter(
          (r) =>
            (!startDate || r.date >= startDate) &&
            (!endDate || r.date <= endDate),
        )
        .map((r) => enrichAttendanceRecord(r, allUsers, true));

      const id = `inv_${Date.now()}_${randomHexSuffix(3)}`;
      const {
        totalShifts,
        totalCheckpoints,
        totalDistanceMeters,
        totalHours,
        totalAmount,
      } = buildInvoiceTotals(matched);
      const invoice: InvoiceRecord = {
        id,
        invoiceNumber,
        clientName,
        clientAddress:
          typeof body?.clientAddress === "string"
            ? body.clientAddress.trim() || null
            : null,
        startDate,
        endDate,
        courierId,
        courierName:
          courierId !== "all"
            ? allUsers[courierId]?.name || matched[0]?.courierName || null
            : "Semua Kurir",
        totalShifts,
        totalCheckpoints,
        totalDistanceMeters,
        totalHours,
        totalAmount,
        notes:
          typeof body?.notes === "string" ? body.notes.trim() || null : null,
        createdBy: actor.id,
        createdAt: new Date().toISOString(),
      };
      await rtdbPut(`invoices/${id}`, invoice);
      return { invoice } as T;
    }
  }

  // Schedules (my)
  if (pathOnly === "/api/kurir/schedules/my" && method === "GET") {
    const [rawSettings, rawSchedules, rawLeaves, allUsers] = await Promise.all([
      rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${actor.id}`),
      rtdbGet<Record<string, unknown>>("shiftSchedules"),
      rtdbGet<Record<string, unknown>>("leaveRequests"),
      loadUsers(),
    ]);
    const settings = buildSettings(actor.id, rawSettings);
    const today = getWibDateYmd();
    const myLeaves = flattenLeaves(rawLeaves, allUsers).filter(
      (l) => l.courierId === actor.id && l.status === "approved",
    );
    const myShifts = flattenSchedules(rawSchedules).filter(
      (s) => s.courierId === actor.id && s.status !== "cancelled",
    );
    const rawStart = params.get("startDate")?.trim();
    const rawEnd = params.get("endDate")?.trim();
    const rawMonth = params.get("month")?.trim();
    const rawDaysAhead = params.get("daysAhead")?.trim();
    const {
      startDate: rangeStart,
      endDate: rangeEnd,
      mode,
    } = resolveScheduleWindow({
      todayYmd: today,
      month: rawMonth,
      startDate: rawStart,
      endDate: rawEnd,
      daysAhead: rawDaysAhead ? Number(rawDaysAhead || 7) : undefined,
    });

    const {
      days,
      today: todayDay,
      upcoming,
    } = buildScheduleDays({
      startDate: rangeStart,
      endDate: rangeEnd,
      todayYmd: today,
      shifts: myShifts.map((s) => ({
        ...s,
        area: actor.area,
      })),
      leaves: myLeaves,
      defaultToleranceMinutes:
        settings.lateToleranceMinutes ??
        DEFAULT_SHIFT_DEFAULTS.lateToleranceMinutes,
      fallbackArea: actor.area,
    });

    const [workLocationIsAllArea, shiftProfile, rawCheckpointAreaProfiles] =
      await Promise.all([
        resolveAllAreaMode(settings, (profileId) =>
          rtdbGet<WorkLocationProfileRecord>(
            `workLocationProfiles/${profileId}`,
          ),
        ),
        settings.shiftProfileId
          ? rtdbGet<ShiftProfileRecord>(
              `shiftProfiles/${settings.shiftProfileId}`,
            )
          : Promise.resolve(null),
        settings.checkpointAreaProfileIds &&
        settings.checkpointAreaProfileIds.length > 0
          ? rtdbGet<Record<string, CheckpointAreaProfileRecord>>(
              "checkpointAreaProfiles",
            )
          : Promise.resolve(null),
      ]);

    const checkpointAreaProfiles: CheckpointAreaProfileRecord[] = (
      settings.checkpointAreaProfileIds ?? []
    )
      .map((id) =>
        id === ALL_AREA_CHECKPOINT_PROFILE_ID
          ? rawCheckpointAreaProfiles?.[id] ||
            DEFAULT_ALL_AREA_CHECKPOINT_PROFILE
          : rawCheckpointAreaProfiles?.[id],
      )
      .filter((p): p is CheckpointAreaProfileRecord => Boolean(p && p.id));

    return {
      defaultShift: {
        label: settings.shiftProfileName || `Shift ${actor.area}`,
        area: actor.area,
        startTime: settings.defaultStartTime,
        endTime: settings.defaultEndTime,
      },
      today: todayDay,
      upcoming,
      days,
      startDate: rangeStart,
      endDate: rangeEnd,
      mode,
      workLocationProfileId: settings.workLocationProfileId ?? null,
      workLocationProfileName: settings.workLocationProfileName ?? null,
      workLocationIsAllArea,
      workLocation: settings.workLocation,
      checkpoints: settings.checkpoints,
      shiftLocations: shiftProfile?.locations ?? [],
      checkpointAreaProfiles,
    } as T;
  }

  // Leaves
  if (
    pathOnly === "/api/kurir/leaves" ||
    pathOnly === "/api/kurir/leaves/pending"
  ) {
    const [rawLeaves, allUsers] = await Promise.all([
      rtdbGet<Record<string, unknown>>("leaveRequests"),
      loadUsers(),
    ]);
    if (method === "GET") {
      const statusFilter = params.get("status") || "";
      const courierFilter = params.get("courierId") || "";
      const list = flattenLeaves(rawLeaves, allUsers)
        .filter((l) =>
          pathOnly.endsWith("/pending")
            ? isAdmin && l.status === "pending"
            : isAdmin || l.courierId === actor.id,
        )
        .filter(
          (l) =>
            !statusFilter ||
            statusFilter === "all" ||
            l.status === statusFilter,
        )
        .filter(
          (l) =>
            !courierFilter ||
            courierFilter === "all" ||
            l.courierId === courierFilter,
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        requests: list,
        pendingCount: list.filter((l) => l.status === "pending").length,
      } as T;
    }
    if (method === "POST") {
      const nowIso = new Date().toISOString();
      const id = `lv-${Date.now().toString(36)}-${randomHexSuffix(3)}`;
      const item: LeaveItem = {
        id,
        courierId: actor.id,
        courierName: actor.name,
        employeeId: actor.employeeId,
        area: actor.area,
        startDate: String(body?.startDate || getWibDateYmd()),
        endDate: String(body?.endDate || getWibDateYmd()),
        type: (body?.type as LeaveItem["type"]) || "izin",
        reason: String(body?.reason || ""),
        status: "pending",
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await rtdbPut(`leaveRequests/${actor.id}/${id}`, item);
      return { request: item } as T;
    }
  }

  if (pathOnly.startsWith("/api/kurir/leaves/")) {
    const parts = pathOnly.split("/");
    const reqId = decodeURIComponent(parts[4] || "");
    const [rawLeaves, allUsers] = await Promise.all([
      rtdbGet<Record<string, unknown>>("leaveRequests"),
      loadUsers(),
    ]);
    const found = flattenLeaves(rawLeaves, allUsers).find(
      (l) => l.id === reqId,
    );
    if (!found) throw new StaticApiError("Pengajuan tidak ditemukan.", 404);
    const leavePath =
      rawLeaves && (rawLeaves as Record<string, unknown>)[reqId]
        ? `leaveRequests/${reqId}`
        : `leaveRequests/${found.courierId}/${reqId}`;

    if (parts[5] === "cancel" && method === "POST") {
      const updated: LeaveItem = {
        ...found,
        status: "cancelled",
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(leavePath, updated);
      return { request: updated } as T;
    }
    if (method === "PATCH") {
      if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
      const updated: LeaveItem = {
        ...found,
        status: (body?.decision as LeaveItem["status"]) || "approved",
        reviewedBy: actor.name,
        reviewedAt: new Date().toISOString(),
        reviewNote:
          typeof body?.reviewNote === "string" ? body.reviewNote : null,
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(leavePath, updated);
      return { request: updated } as T;
    }
    return { request: found } as T;
  }

  // Couriers management
  if (pathOnly === "/api/kurir/couriers") {
    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
    const [users, allSettings, rawShifts] = await Promise.all([
      loadUsers(),
      rtdbGet<Record<string, Partial<CourierWorkSettings>>>("courierSettings"),
      rtdbGet<Record<string, Record<string, ActiveShiftRecord>>>(
        "activeShifts",
      ),
    ]);

    if (method === "GET") {
      const includeInactive = params.get("includeInactive") !== "false";
      const searchQ = (params.get("search") || "").trim().toLowerCase();
      const todayYmd = getWibDateYmd();
      const shiftsByUser: Record<string, ActiveShiftRecord> = {};
      if (rawShifts && typeof rawShifts === "object") {
        // Legacy flat entries activeShifts/{userId} hanya jika berasal dari tanggal hari ini
        for (const [key, val] of Object.entries(rawShifts)) {
          if (!val || typeof val !== "object") continue;
          const obj = val as unknown as Record<string, unknown>;
          if (
            !/^\d{4}-\d{2}-\d{2}$/.test(key) &&
            typeof obj.status === "string"
          ) {
            const legacyDate = obj.date
              ? String(obj.date)
              : obj.clockInAt
                ? getWibDateYmd(new Date(String(obj.clockInAt)))
                : "";
            if (legacyDate === todayYmd) {
              shiftsByUser[key] = val as unknown as ActiveShiftRecord;
            }
          }
        }
        // Date-nested entries hanya untuk hari ini (`activeShifts/{todayYmd}/{userId}`)
        const byUser = rawShifts[todayYmd];
        if (byUser && typeof byUser === "object") {
          for (const [uid, shift] of Object.entries(byUser)) {
            if (!shift || typeof shift !== "object") continue;
            shiftsByUser[uid] = shift;
          }
        }
      }
      const allCouriersList: ManagedCourierAccount[] = Object.values(users)
        .filter((u) => u.role === "kurir")
        .map((u) => ({
          id: u.id,
          name: u.name,
          username: u.username || u.employeeId.toLowerCase(),
          email: u.email,
          phone: u.phone,
          employeeId: u.employeeId,
          role: u.role,
          area: u.area,
          vehicle: u.vehicle,
          vehiclePlate: u.vehiclePlate ?? null,
          birthDate: u.birthDate ?? null,
          address: u.address ?? null,
          avatarUrl: u.avatarUrl,
          active: u.statusAktif,
          deactivatedAt: u.deactivatedAt ?? null,
          profileCompletenessPct: computeProfileCompletenessPct(u),
          dailyRate: u.dailyRate,
          invoicingRate:
            typeof u.invoicingRate === "number" ? u.invoicingRate : null,
          mustChangePassword: Boolean(u.mustChangePassword),
          settings: buildSettings(u.id, allSettings?.[u.id]),
          activeShift: shiftsByUser[u.id] || null,
        }))
        .sort((a, b) => {
          if (a.active !== b.active) return a.active ? -1 : 1;
          return a.name.localeCompare(b.name, "id");
        });
      const list = allCouriersList.filter((c) => {
        if (!includeInactive && !c.active) return false;
        if (!searchQ) return true;
        return (
          c.name.toLowerCase().includes(searchQ) ||
          c.employeeId.toLowerCase().includes(searchQ) ||
          c.email.toLowerCase().includes(searchQ) ||
          c.phone.toLowerCase().includes(searchQ) ||
          c.area.toLowerCase().includes(searchQ)
        );
      });
      return {
        couriers: list,
        summary: {
          total: allCouriersList.length,
          active: allCouriersList.filter((c) => c.active).length,
          inactive: allCouriersList.filter((c) => !c.active).length,
          withWorkLocation: allCouriersList.filter((c) =>
            Boolean(c.settings.workLocation),
          ).length,
          withCheckpoints: allCouriersList.filter((c) =>
            c.settings.checkpoints.some((cp) => cp.active),
          ).length,
        },
      } as T;
    }

    if (method === "POST") {
      const tempPass = String(body?.temporaryPassword || "");
      if (tempPass.length < 6) {
        throw new StaticApiError(
          "Kata sandi sementara minimal 6 karakter.",
          422,
        );
      }
      const email = String(body?.email || "")
        .trim()
        .toLowerCase();
      const count = Object.values(users).filter(
        (u) => u.role === "kurir",
      ).length;
      const employeeId = `KRR-${String(count + 1).padStart(3, "0")}`;
      const username = String(body?.username || employeeId.toLowerCase())
        .trim()
        .toLowerCase();
      if (
        email &&
        Object.values(users).some((u) => u.email.toLowerCase() === email)
      ) {
        throw new StaticApiError("Email sudah digunakan akun lain.", 409);
      }
      if (
        username &&
        Object.values(users).some((u) => u.username?.toLowerCase() === username)
      ) {
        throw new StaticApiError("Username sudah digunakan akun lain.", 409);
      }
      const nowIso = new Date().toISOString();
      const id = `u-kurir-${Date.now().toString(36)}-${randomHexSuffix(3)}`;
      const role: UserRole =
        body?.role === "administrator" ? "administrator" : "kurir";
      const fullName =
        [body?.firstName, body?.middleName, body?.lastName]
          .map((v) => (typeof v === "string" ? v.trim() : ""))
          .filter(Boolean)
          .join(" ") || String(body?.name || "Pengguna Baru");

      const newUser: KurirUser = {
        id,
        employeeId,
        name: fullName,
        firstName: typeof body?.firstName === "string" ? body.firstName : null,
        middleName:
          typeof body?.middleName === "string" ? body.middleName : null,
        lastName: typeof body?.lastName === "string" ? body.lastName : null,
        username,
        email,
        phone: String(body?.phone || ""),
        role,
        position:
          role === "administrator" ? "Administrator" : "Kurir Pengiriman",
        area: String(body?.area || "Area Operasional"),
        joinDate: getWibDateYmd(),
        status: "Aktif",
        statusAktif: true,
        vehicle: String(body?.vehicle || ""),
        vehiclePlate:
          typeof body?.vehiclePlate === "string" ? body.vehiclePlate : null,
        birthDate: typeof body?.birthDate === "string" ? body.birthDate : null,
        address: typeof body?.address === "string" ? body.address : null,
        emergencyContact:
          body?.emergencyContact && typeof body.emergencyContact === "object"
            ? (body.emergencyContact as { name: string; phone: string })
            : null,
        avatarUrl: "/logo-icon.png",
        tarifPerJam: 18750,
        dailyRate:
          role === "administrator"
            ? 0
            : typeof body?.dailyRate === "number"
              ? body.dailyRate
              : 150000,
        invoicingRate:
          role === "administrator"
            ? null
            : typeof body?.invoicingRate === "number" && body.invoicingRate >= 0
              ? body.invoicingRate
              : null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const settings = buildSettings(id, body as Partial<CourierWorkSettings>);
      await rtdbPatch("", {
        [`users/${id}`]: newUser,
        [`courierSettings/${id}`]: settings,
        [`clientCredentials/${id}`]: {
          sha256: await sha256Hex(tempPass),
          updatedAt: nowIso,
        },
      });
      return {
        courier: {
          ...newUser,
          username: newUser.username || employeeId.toLowerCase(),
          active: true,
          deactivatedAt: null,
          profileCompletenessPct: computeProfileCompletenessPct(newUser),
          settings,
        },
      } as T;
    }
  }

  if (pathOnly.startsWith("/api/kurir/couriers/")) {
    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
    const parts = pathOnly.split("/");
    const cid = decodeURIComponent(parts[4] || "");
    const sub = parts[5] || "";
    const users = await loadUsers();
    const target = users[cid];
    if (!target) throw new StaticApiError("Akun tidak ditemukan.", 404);
    const rawSet = await rtdbGet<Partial<CourierWorkSettings>>(
      `courierSettings/${cid}`,
    );
    const settings = buildSettings(cid, rawSet);

    if (!sub && method === "DELETE") {
      if (cid === actor.id) {
        throw new StaticApiError("Tidak dapat menghapus akun sendiri.", 400);
      }
      await rtdbPatch("", {
        [`users/${cid}`]: null,
        [`courierSettings/${cid}`]: null,
        [`clientCredentials/${cid}`]: null,
      });
      return { ok: true, deletedCourierId: cid } as T;
    }

    if (!sub && method === "PUT") {
      const nextRole =
        body?.role === "administrator" || body?.role === "kurir"
          ? body.role
          : target.role;
      const updated: KurirUser = {
        ...target,
        employeeId:
          typeof body?.employeeId === "string"
            ? body.employeeId.trim().toUpperCase()
            : target.employeeId,
        name: typeof body?.name === "string" ? body.name.trim() : target.name,
        username:
          typeof body?.username === "string"
            ? body.username.trim().toLowerCase()
            : target.username,
        email:
          typeof body?.email === "string"
            ? body.email.trim().toLowerCase()
            : target.email,
        phone:
          typeof body?.phone === "string" ? body.phone.trim() : target.phone,
        role: nextRole,
        area: typeof body?.area === "string" ? body.area.trim() : target.area,
        vehicle:
          typeof body?.vehicle === "string"
            ? body.vehicle.trim()
            : target.vehicle,
        vehiclePlate:
          body?.vehiclePlate !== undefined
            ? (body.vehiclePlate as string | null)
            : (target.vehiclePlate ?? null),
        birthDate:
          body?.birthDate !== undefined
            ? (body.birthDate as string | null)
            : (target.birthDate ?? null),
        dailyRate:
          typeof body?.dailyRate === "number"
            ? body.dailyRate
            : target.dailyRate,
        invoicingRate:
          nextRole === "administrator"
            ? null
            : body?.invoicingRate !== undefined
              ? typeof body.invoicingRate === "number" &&
                body.invoicingRate >= 0
                ? body.invoicingRate
                : null
              : (target.invoicingRate ?? null),
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`users/${cid}`, updated);
      return {
        courier: {
          ...updated,
          username: updated.username || updated.employeeId.toLowerCase(),
          active: updated.statusAktif,
          deactivatedAt: updated.deactivatedAt ?? null,
          profileCompletenessPct: computeProfileCompletenessPct(updated),
          settings,
        },
      } as T;
    }

    if (sub === "settings" && (method === "PATCH" || method === "PUT")) {
      const patchBody = (body as Partial<CourierWorkSettings>) || {};
      const nextWorkLocation =
        patchBody.workLocationProfileId === ALL_AREA_WORK_LOCATION_PROFILE_ID
          ? null
          : patchBody.workLocation !== undefined
            ? patchBody.workLocation
            : settings.workLocation;
      const nextProfileId =
        patchBody.workLocationProfileId !== undefined
          ? patchBody.workLocationProfileId
          : patchBody.workLocation !== undefined
            ? patchBody.workLocation
              ? null
              : ALL_AREA_WORK_LOCATION_PROFILE_ID
            : (settings.workLocationProfileId ??
              (nextWorkLocation ? null : ALL_AREA_WORK_LOCATION_PROFILE_ID));
      const nextProfileName =
        patchBody.workLocationProfileName !== undefined
          ? patchBody.workLocationProfileName
          : nextProfileId === ALL_AREA_WORK_LOCATION_PROFILE_ID
            ? "All Area"
            : patchBody.workLocation !== undefined
              ? null
              : (settings.workLocationProfileName ?? null);

      const nextSettings: CourierWorkSettings = {
        ...settings,
        ...patchBody,
        workLocationProfileId: nextProfileId,
        workLocationProfileName: nextProfileName,
        workLocation: nextWorkLocation,
        courierId: cid,
        updatedBy: actor.id,
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`courierSettings/${cid}`, nextSettings);
      return {
        courier: {
          ...target,
          username: target.username || target.employeeId.toLowerCase(),
          active: target.statusAktif,
          deactivatedAt: target.deactivatedAt ?? null,
          profileCompletenessPct: computeProfileCompletenessPct(target),
          settings: nextSettings,
        },
      } as T;
    }

    if (sub === "location" && method === "PUT") {
      const nextSettings: CourierWorkSettings = {
        ...settings,
        workLocation: (body as unknown as CourierWorkLocation | null) ?? null,
        updatedBy: actor.id,
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`courierSettings/${cid}`, nextSettings);
      return { workLocation: nextSettings.workLocation } as T;
    }

    if (sub === "checkpoints" && method === "POST") {
      const cp: CourierCheckpoint = {
        id: `cp_${Date.now().toString(36)}_${randomHexSuffix(3)}`,
        name: String(body?.name || "Titik Penempatan"),
        lat: Number(body?.lat),
        lng: Number(body?.lng),
        radiusMeters: Number(body?.radiusMeters || 150),
        purpose: (body?.purpose as CourierCheckpoint["purpose"]) || "both",
        active: body?.active !== false,
      };
      const nextSettings: CourierWorkSettings = {
        ...settings,
        checkpoints: [...settings.checkpoints, cp],
        updatedBy: actor.id,
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`courierSettings/${cid}`, nextSettings);
      return { checkpoint: cp, settings: nextSettings } as T;
    }

    if (sub === "status" && method === "PATCH") {
      const active = Boolean(body?.active);
      const updated: KurirUser = {
        ...target,
        statusAktif: active,
        status: active ? "Aktif" : "Nonaktif",
        deactivatedAt: active ? null : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`users/${cid}`, updated);
      return {
        courier: {
          ...updated,
          username: updated.username || updated.employeeId.toLowerCase(),
          active: updated.statusAktif,
          deactivatedAt: updated.deactivatedAt ?? null,
          profileCompletenessPct: computeProfileCompletenessPct(updated),
          settings,
        },
        revokedSessions: 0,
      } as T;
    }

    if (sub === "reset-password" && method === "POST") {
      const tempPass = String(body?.temporaryPassword || "");
      if (tempPass.length < 6) {
        throw new StaticApiError(
          "Kata sandi sementara minimal 6 karakter.",
          422,
        );
      }
      await rtdbPut(`clientCredentials/${cid}`, {
        sha256: await sha256Hex(tempPass),
        updatedAt: new Date().toISOString(),
      });
      return {
        courierId: cid,
        mustChangePassword: Boolean(body?.mustChangePassword ?? true),
        revokedSessions: 0,
      } as T;
    }
  }

  // Shift profiles
  if (
    pathOnly === "/api/kurir/shift-profiles" ||
    pathOnly.startsWith("/api/kurir/shift-profiles/")
  ) {
    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
    const parts = pathOnly.split("/");
    const profileId = parts[4] ? decodeURIComponent(parts[4]) : null;
    const raw =
      (await rtdbGet<Record<string, ShiftProfileRecord>>("shiftProfiles")) ||
      {};
    if (!profileId && method === "GET") {
      return { profiles: Object.values(raw) } as T;
    }
    if (!profileId && method === "POST") {
      const id = `sp-${Date.now().toString(36)}-${randomHexSuffix(3)}`;
      const rawLocations = Array.isArray(body?.locations)
        ? (body.locations as ShiftLocationRule[]).map((loc, idx) => ({
            id: loc.id || `sloc_${Date.now().toString(36)}_${idx + 1}`,
            name: String(loc.name || "").trim(),
            lat: Number(Number(loc.lat).toFixed(6)),
            lng: Number(Number(loc.lng).toFixed(6)),
            radiusMeters: Math.round(Number(loc.radiusMeters) || 150),
            purpose: loc.purpose || "both",
            workLocationProfileId: loc.workLocationProfileId ?? null,
          }))
        : [];
      const profile: ShiftProfileRecord = {
        id,
        name: String(body?.name || "Shift"),
        startTime: String(body?.startTime || "08:00"),
        endTime: String(body?.endTime || "17:00"),
        toleranceMinutes: Number(body?.toleranceMinutes ?? 15),
        workDays: Array.isArray(body?.workDays)
          ? (body.workDays as number[])
          : [1, 2, 3, 4, 5, 6],
        description:
          typeof body?.description === "string" ? body.description : null,
        workLocation:
          (body?.workLocation as CourierWorkLocation | null) ?? null,
        locations: rawLocations,
        createdBy: actor.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`shiftProfiles/${id}`, profile);
      return { profile } as T;
    }
    if (profileId && (method === "PATCH" || method === "PUT")) {
      const existing = raw[profileId];
      if (!existing)
        throw new StaticApiError("Profil shift tidak ditemukan.", 404);
      const patch = body as Partial<ShiftProfileRecord>;
      const nextLocations = Array.isArray(patch?.locations)
        ? patch.locations.map((loc, idx) => ({
            id: loc.id || `sloc_${Date.now().toString(36)}_${idx + 1}`,
            name: String(loc.name || "").trim(),
            lat: Number(Number(loc.lat).toFixed(6)),
            lng: Number(Number(loc.lng).toFixed(6)),
            radiusMeters: Math.round(Number(loc.radiusMeters) || 150),
            purpose: loc.purpose || "both",
            workLocationProfileId: loc.workLocationProfileId ?? null,
          }))
        : (existing.locations ?? []);
      const updated: ShiftProfileRecord = {
        ...existing,
        ...patch,
        locations: nextLocations,
        id: profileId,
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`shiftProfiles/${profileId}`, updated);
      return { profile: updated } as T;
    }
    if (profileId && method === "DELETE") {
      await rtdbDelete(`shiftProfiles/${profileId}`);
      return { ok: true, deletedProfileId: profileId } as T;
    }
  }

  // Work location profiles
  if (
    pathOnly === "/api/kurir/work-location-profiles" ||
    pathOnly.startsWith("/api/kurir/work-location-profiles/")
  ) {
    const parts = pathOnly.split("/");
    const profileId = parts[4] ? decodeURIComponent(parts[4]) : null;
    const raw =
      (await rtdbGet<Record<string, WorkLocationProfileRecord>>(
        "workLocationProfiles",
      )) || {};

    if (!profileId && method === "GET") {
      const custom = Object.values(raw)
        .filter(
          (item) =>
            item &&
            typeof item === "object" &&
            item.id &&
            item.id !== ALL_AREA_WORK_LOCATION_PROFILE_ID,
        )
        .sort((a, b) => a.name.localeCompare(b.name, "id"));
      const defaultProfile =
        raw[ALL_AREA_WORK_LOCATION_PROFILE_ID] ||
        DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE;
      return { profiles: [defaultProfile, ...custom] } as T;
    }

    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);

    if (!profileId && method === "POST") {
      const name = String(body?.name || "").trim();
      if (name.length < 2) {
        throw new StaticApiError(
          "Nama profil lokasi kerja minimal 2 karakter.",
          422,
        );
      }
      const isAllArea = Boolean(body?.isAllArea);
      const lat = isAllArea
        ? null
        : typeof body?.lat === "number" && Number.isFinite(body.lat)
          ? body.lat
          : Number.NaN;
      const lng = isAllArea
        ? null
        : typeof body?.lng === "number" && Number.isFinite(body.lng)
          ? body.lng
          : Number.NaN;
      const radiusMeters = isAllArea
        ? null
        : typeof body?.radiusMeters === "number" &&
            Number.isFinite(body.radiusMeters)
          ? body.radiusMeters
          : Number.NaN;
      if (
        !isAllArea &&
        (!Number.isFinite(lat) ||
          (lat as number) < -90 ||
          (lat as number) > 90 ||
          !Number.isFinite(lng) ||
          (lng as number) < -180 ||
          (lng as number) > 180 ||
          !Number.isFinite(radiusMeters) ||
          (radiusMeters as number) < 20 ||
          (radiusMeters as number) > 5000)
      ) {
        throw new StaticApiError(
          "Koordinat dan radius geofence (20–5000m) tidak valid.",
          422,
        );
      }
      const nowIso = new Date().toISOString();
      const id = `wlp-${Date.now().toString(36)}-${randomHexSuffix(3)}`;
      const profile: WorkLocationProfileRecord = {
        id,
        name,
        isAllArea,
        lat: isAllArea ? null : Number((lat as number).toFixed(6)),
        lng: isAllArea ? null : Number((lng as number).toFixed(6)),
        radiusMeters: isAllArea ? null : Math.round(radiusMeters as number),
        description:
          typeof body?.description === "string" && body.description.trim()
            ? body.description.trim()
            : null,
        isDefault: false,
        createdBy: actor.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await rtdbPut(`workLocationProfiles/${id}`, profile);
      return { profile } as T;
    }

    if (profileId && (method === "PATCH" || method === "PUT")) {
      if (profileId === ALL_AREA_WORK_LOCATION_PROFILE_ID) {
        throw new StaticApiError(
          "Profil default All Area tidak dapat diubah.",
          400,
        );
      }
      const existing = raw[profileId];
      if (!existing) {
        throw new StaticApiError("Profil lokasi kerja tidak ditemukan.", 404);
      }
      if (
        body?.name !== undefined &&
        (typeof body.name !== "string" || body.name.trim().length < 2)
      ) {
        throw new StaticApiError(
          "Nama profil lokasi kerja minimal 2 karakter.",
          422,
        );
      }
      const nextIsAllArea =
        body?.isAllArea !== undefined
          ? Boolean(body.isAllArea)
          : Boolean(existing.isAllArea);
      const nextLat = nextIsAllArea
        ? null
        : body?.lat !== undefined
          ? typeof body.lat === "number" && Number.isFinite(body.lat)
            ? body.lat
            : Number.NaN
          : existing.lat;
      const nextLng = nextIsAllArea
        ? null
        : body?.lng !== undefined
          ? typeof body.lng === "number" && Number.isFinite(body.lng)
            ? body.lng
            : Number.NaN
          : existing.lng;
      const nextRadius = nextIsAllArea
        ? null
        : body?.radiusMeters !== undefined
          ? typeof body.radiusMeters === "number" &&
            Number.isFinite(body.radiusMeters)
            ? body.radiusMeters
            : Number.NaN
          : existing.radiusMeters;
      if (
        !nextIsAllArea &&
        (typeof nextLat !== "number" ||
          !Number.isFinite(nextLat) ||
          nextLat < -90 ||
          nextLat > 90 ||
          typeof nextLng !== "number" ||
          !Number.isFinite(nextLng) ||
          nextLng < -180 ||
          nextLng > 180 ||
          typeof nextRadius !== "number" ||
          !Number.isFinite(nextRadius) ||
          nextRadius < 20 ||
          nextRadius > 5000)
      ) {
        throw new StaticApiError(
          "Koordinat dan radius geofence (20–5000m) tidak valid.",
          422,
        );
      }
      const updated: WorkLocationProfileRecord = {
        ...existing,
        id: profileId,
        name:
          typeof body?.name === "string" && body.name.trim().length >= 2
            ? body.name.trim()
            : existing.name,
        isAllArea: nextIsAllArea,
        lat: nextIsAllArea ? null : Number((nextLat as number).toFixed(6)),
        lng: nextIsAllArea ? null : Number((nextLng as number).toFixed(6)),
        radiusMeters: nextIsAllArea ? null : Math.round(nextRadius as number),
        description:
          body?.description !== undefined
            ? typeof body.description === "string" && body.description.trim()
              ? body.description.trim()
              : null
            : (existing.description ?? null),
        isDefault: false,
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`workLocationProfiles/${profileId}`, updated);
      return { profile: updated } as T;
    }

    if (profileId && method === "DELETE") {
      if (profileId === ALL_AREA_WORK_LOCATION_PROFILE_ID) {
        throw new StaticApiError(
          "Profil default All Area tidak dapat dihapus.",
          400,
        );
      }
      if (!raw[profileId]) {
        throw new StaticApiError("Profil lokasi kerja tidak ditemukan.", 404);
      }
      await rtdbDelete(`workLocationProfiles/${profileId}`);
      return { ok: true, deletedProfileId: profileId } as T;
    }
  }

  // Checkpoint area profiles
  if (
    pathOnly === "/api/kurir/checkpoint-area-profiles" ||
    pathOnly.startsWith("/api/kurir/checkpoint-area-profiles/")
  ) {
    const parts = pathOnly.split("/");
    const profileId = parts[4] ? decodeURIComponent(parts[4]) : null;
    const raw =
      (await rtdbGet<Record<string, CheckpointAreaProfileRecord>>(
        "checkpointAreaProfiles",
      )) || {};

    if (!profileId && method === "GET") {
      const customProfiles = Object.values(raw)
        .filter(
          (item) =>
            item &&
            typeof item === "object" &&
            item.id &&
            item.id !== ALL_AREA_CHECKPOINT_PROFILE_ID,
        )
        .sort((a, b) => a.name.localeCompare(b.name, "id"));
      const defaultProfile =
        raw[ALL_AREA_CHECKPOINT_PROFILE_ID] ||
        DEFAULT_ALL_AREA_CHECKPOINT_PROFILE;
      return { profiles: [defaultProfile, ...customProfiles] } as T;
    }

    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);

    if (!profileId && method === "POST") {
      const name = String(body?.name || "").trim();
      if (name.length < 2) {
        throw new StaticApiError(
          "Nama profil area checkpoint minimal 2 karakter.",
          422,
        );
      }
      const isAllArea = Boolean(body?.isAllArea);
      const lat = isAllArea ? null : Number(body?.lat);
      const lng = isAllArea ? null : Number(body?.lng);
      const radiusMeters = isAllArea ? null : Number(body?.radiusMeters);
      if (
        !isAllArea &&
        (!Number.isFinite(lat) ||
          (lat as number) < -90 ||
          (lat as number) > 90 ||
          !Number.isFinite(lng) ||
          (lng as number) < -180 ||
          (lng as number) > 180 ||
          !Number.isFinite(radiusMeters) ||
          (radiusMeters as number) < 20 ||
          (radiusMeters as number) > 5000)
      ) {
        throw new StaticApiError(
          "Koordinat dan radius geofence (20–5000m) tidak valid.",
          422,
        );
      }
      const nowIso = new Date().toISOString();
      const id = `cap-${Date.now().toString(36)}-${randomHexSuffix(3)}`;
      const profile: CheckpointAreaProfileRecord = {
        id,
        name,
        isAllArea,
        lat: isAllArea ? null : Number((lat as number).toFixed(6)),
        lng: isAllArea ? null : Number((lng as number).toFixed(6)),
        radiusMeters: isAllArea ? null : Math.round(radiusMeters as number),
        description:
          typeof body?.description === "string" && body.description.trim()
            ? body.description.trim()
            : null,
        createdBy: actor.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await rtdbPut(`checkpointAreaProfiles/${id}`, profile);
      return { profile } as T;
    }

    if (profileId && (method === "PATCH" || method === "PUT")) {
      if (profileId === ALL_AREA_CHECKPOINT_PROFILE_ID) {
        throw new StaticApiError(
          'Profil bawaan "All Area" tidak dapat diubah.',
          400,
        );
      }
      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(profileId)) {
        throw new StaticApiError("ID profil area checkpoint tidak valid.", 422);
      }
      const existing = raw[profileId];
      if (!existing) {
        throw new StaticApiError(
          "Profil area checkpoint tidak ditemukan.",
          404,
        );
      }
      if (
        body?.name !== undefined &&
        (typeof body.name !== "string" || body.name.trim().length < 2)
      ) {
        throw new StaticApiError(
          "Nama profil area checkpoint minimal 2 karakter.",
          422,
        );
      }
      const nextIsAllArea =
        body?.isAllArea !== undefined
          ? Boolean(body.isAllArea)
          : Boolean(existing.isAllArea);
      const nextLat = nextIsAllArea
        ? null
        : body?.lat !== undefined
          ? Number(body.lat)
          : existing.lat;
      const nextLng = nextIsAllArea
        ? null
        : body?.lng !== undefined
          ? Number(body.lng)
          : existing.lng;
      const nextRadius = nextIsAllArea
        ? null
        : body?.radiusMeters !== undefined
          ? Number(body.radiusMeters)
          : existing.radiusMeters;
      if (
        !nextIsAllArea &&
        (typeof nextLat !== "number" ||
          !Number.isFinite(nextLat) ||
          nextLat < -90 ||
          nextLat > 90 ||
          typeof nextLng !== "number" ||
          !Number.isFinite(nextLng) ||
          nextLng < -180 ||
          nextLng > 180 ||
          typeof nextRadius !== "number" ||
          !Number.isFinite(nextRadius) ||
          nextRadius < 20 ||
          nextRadius > 5000)
      ) {
        throw new StaticApiError(
          "Koordinat dan radius geofence (20–5000m) tidak valid.",
          422,
        );
      }
      const updated: CheckpointAreaProfileRecord = {
        ...existing,
        id: profileId,
        name:
          typeof body?.name === "string" && body.name.trim().length >= 2
            ? body.name.trim()
            : existing.name,
        isAllArea: nextIsAllArea,
        lat: nextIsAllArea ? null : Number((nextLat as number).toFixed(6)),
        lng: nextIsAllArea ? null : Number((nextLng as number).toFixed(6)),
        radiusMeters: nextIsAllArea ? null : Math.round(nextRadius as number),
        description:
          body?.description !== undefined
            ? typeof body.description === "string" && body.description.trim()
              ? body.description.trim()
              : null
            : (existing.description ?? null),
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`checkpointAreaProfiles/${profileId}`, updated);
      return { profile: updated } as T;
    }

    if (profileId && method === "DELETE") {
      if (profileId === ALL_AREA_CHECKPOINT_PROFILE_ID) {
        throw new StaticApiError(
          'Profil bawaan "All Area" tidak dapat dihapus.',
          400,
        );
      }
      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(profileId)) {
        throw new StaticApiError("ID profil area checkpoint tidak valid.", 422);
      }
      if (!raw[profileId]) {
        throw new StaticApiError(
          "Profil area checkpoint tidak ditemukan.",
          404,
        );
      }
      await rtdbDelete(`checkpointAreaProfiles/${profileId}`);
      const allSettings =
        (await rtdbGet<Record<string, Partial<CourierWorkSettings>>>(
          "courierSettings",
        )) || {};
      const nowIso = new Date().toISOString();
      await Promise.all(
        Object.entries(allSettings)
          .filter(
            ([, settings]) =>
              settings &&
              typeof settings === "object" &&
              Array.isArray(settings.checkpointAreaProfileIds) &&
              settings.checkpointAreaProfileIds.includes(profileId),
          )
          .map(([courierId, settings]) =>
            rtdbPatch(`courierSettings/${courierId}`, {
              checkpointAreaProfileIds:
                settings.checkpointAreaProfileIds?.filter(
                  (id) => id !== profileId,
                ) ?? [],
              updatedAt: nowIso,
            }),
          ),
      );
      return { ok: true, deletedProfileId: profileId } as T;
    }
  }

  // Schedules CRUD
  if (
    pathOnly === "/api/kurir/schedules" ||
    pathOnly.startsWith("/api/kurir/schedules/")
  ) {
    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
    const parts = pathOnly.split("/");
    const shiftIdParam = parts[4] ? decodeURIComponent(parts[4]) : null;
    const [rawSchedules, rawLeaves, allUsers] = await Promise.all([
      rtdbGet<Record<string, unknown>>("shiftSchedules"),
      rtdbGet<Record<string, unknown>>("leaveRequests"),
      loadUsers(),
    ]);

    if (!shiftIdParam && method === "GET") {
      const weekStart =
        params.get("weekStart") || getMondayOfWeekYmd(getWibDateYmd());
      const startDate = params.get("startDate") || weekStart;
      const endDate = params.get("endDate") || addDaysYmd(weekStart, 6);
      const courierFilter = params.get("courierId") || "";
      const includeCancelled = params.get("includeCancelled") === "true";
      const shifts = flattenSchedules(rawSchedules)
        .filter((s) => s.date >= startDate && s.date <= endDate)
        .filter((s) => includeCancelled || s.status !== "cancelled")
        .filter(
          (s) =>
            !courierFilter ||
            courierFilter === "all" ||
            s.courierId === courierFilter,
        )
        .map((s) => {
          const u = allUsers[s.courierId];
          return {
            shiftId: s.shiftId,
            courierId: s.courierId,
            courierName: u?.name || "Kurir",
            employeeId: u?.employeeId || "-",
            area: u?.area || "-",
            date: s.date,
            startTime: s.startTime,
            endTime: s.endTime,
            toleranceMinutes:
              s.toleranceMinutes ?? DEFAULT_SHIFT_DEFAULTS.lateToleranceMinutes,
            status: s.status,
            note: s.note ?? null,
            updatedAt: s.updatedAt,
            cancelledAt: s.cancelledAt ?? undefined,
          };
        });
      const leaves = flattenLeaves(rawLeaves, allUsers)
        .filter(
          (l) =>
            l.status === "approved" &&
            l.startDate <= endDate &&
            l.endDate >= startDate,
        )
        .map((l) => ({
          id: l.id,
          courierId: l.courierId,
          courierName: l.courierName,
          startDate: l.startDate,
          endDate: l.endDate,
          type: l.type,
          status: "approved" as const,
          reason: l.reason,
          reviewNote: l.reviewNote ?? null,
        }));
      return { weekStart, startDate, endDate, shifts, leaves } as T;
    }

    if (!shiftIdParam && method === "POST") {
      const nowIso = new Date().toISOString();
      const shiftId = `sh_${Date.now().toString(36)}_${randomHexSuffix(3)}`;
      const date = String(body?.date || getWibDateYmd());
      const courierId = String(body?.courierId || "");
      const u = allUsers[courierId];
      if (!u) throw new StaticApiError("Kurir tidak ditemukan.", 404);
      const rec: ShiftScheduleRecord = {
        shiftId,
        courierId,
        date,
        startTime: String(body?.startTime || "08:00"),
        endTime: String(body?.endTime || "17:00"),
        toleranceMinutes:
          typeof body?.toleranceMinutes === "number"
            ? body.toleranceMinutes
            : null,
        status: "active",
        note: typeof body?.note === "string" ? body.note : null,
        createdBy: actor.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await rtdbPut(`shiftSchedules/${date}/${shiftId}`, rec);
      return {
        shift: {
          ...rec,
          courierName: u.name,
          employeeId: u.employeeId,
          area: u.area,
          toleranceMinutes:
            rec.toleranceMinutes ?? DEFAULT_SHIFT_DEFAULTS.lateToleranceMinutes,
        },
      } as T;
    }

    if (shiftIdParam) {
      const found = flattenSchedules(rawSchedules).find(
        (s) => s.shiftId === shiftIdParam,
      );
      if (!found) throw new StaticApiError("Jadwal tidak ditemukan.", 404);
      const u = allUsers[found.courierId];
      if (parts[5] === "cancel" && method === "POST") {
        const nowIso = new Date().toISOString();
        const updated: ShiftScheduleRecord = {
          ...found,
          status: "cancelled",
          cancelledAt: nowIso,
          updatedBy: actor.id,
          updatedAt: nowIso,
        };
        await rtdbPut(`shiftSchedules/${found.date}/${found.shiftId}`, updated);
        return {
          shift: {
            ...updated,
            courierName: u?.name || "Kurir",
            employeeId: u?.employeeId || "-",
            area: u?.area || "-",
            toleranceMinutes:
              updated.toleranceMinutes ??
              DEFAULT_SHIFT_DEFAULTS.lateToleranceMinutes,
          },
        } as T;
      }
      if (method === "PATCH") {
        const nowIso = new Date().toISOString();
        const nextDate =
          typeof body?.date === "string" ? body.date : found.date;
        const updated: ShiftScheduleRecord = {
          ...found,
          date: nextDate,
          startTime:
            typeof body?.startTime === "string"
              ? body.startTime
              : found.startTime,
          endTime:
            typeof body?.endTime === "string" ? body.endTime : found.endTime,
          toleranceMinutes:
            body?.toleranceMinutes !== undefined
              ? (body.toleranceMinutes as number | null)
              : found.toleranceMinutes,
          note:
            body?.note !== undefined
              ? (body.note as string | null)
              : found.note,
          updatedBy: actor.id,
          updatedAt: nowIso,
        };
        if (nextDate !== found.date) {
          await rtdbDelete(`shiftSchedules/${found.date}/${found.shiftId}`);
        }
        await rtdbPut(`shiftSchedules/${nextDate}/${found.shiftId}`, updated);
        return {
          shift: {
            ...updated,
            courierName: u?.name || "Kurir",
            employeeId: u?.employeeId || "-",
            area: u?.area || "-",
            toleranceMinutes:
              updated.toleranceMinutes ??
              DEFAULT_SHIFT_DEFAULTS.lateToleranceMinutes,
          },
        } as T;
      }
    }
  }

  throw new StaticApiError(
    `Endpoint tidak tersedia di mode statis: ${pathOnly}`,
    404,
  );
}
