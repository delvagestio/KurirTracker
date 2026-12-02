import { evaluateCourierCompliance, getWibMinutesFromIso, parseHmToMinutes } from "@/lib/compliance-engine";
import { verifyAttendanceLocation } from "@/lib/location-verification";
import { isOwnerRole, normalizeUserRole } from "@/lib/permissions";
import type {
  CourierCheckpoint,
  CourierWorkLocation,
  CourierWorkSettings,
  ManagedCourierAccount,
} from "@/types/courier-settings";
import type {
  AttendanceRecord,
  CheckpointLogRecord,
  DailySummaryRecord,
  EnrichedAttendanceRecord,
  KurirUser,
  SlaConfig,
  UserRole,
} from "@/types/kurir";
import type { ShiftProfileRecord, ShiftScheduleRecord } from "@/types/schedule";
import type { LeaveItem } from "@/lib/schedule-helpers";

const STATIC_RTDB_URL =
  "https://db1-kurirtracker-default-default-rtdb.asia-southeast1.firebasedatabase.app";
const SESSION_STORAGE_KEY = "kurirtrack_static_session_uid";

const DEFAULT_SLA: SlaConfig = {
  clockInDeadline: "08:00",
  targetMasuk: "08:00",
  targetKeluar: "17:00",
  lateToleranceMinutes: 15,
  toleransiMenit: 15,
  targetShiftHours: 8,
  ambangKepatuhan: 90,
  dailyRate: 150000,
  onTimeIncentive: 25000,
  updatedAt: new Date().toISOString(),
  updatedBy: "system",
};

export class StaticApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

async function rtdbGet<T>(path: string): Promise<T | null> {
  const res = await fetch(`${STATIC_RTDB_URL}/${path}.json`, {
    method: "GET",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new StaticApiError(`Gagal membaca database (${res.status}).`, 502);
  }
  return (await res.json()) as T | null;
}

async function rtdbPut(path: string, value: unknown): Promise<void> {
  const res = await fetch(`${STATIC_RTDB_URL}/${path}.json`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
  if (!res.ok) {
    throw new StaticApiError(`Gagal menyimpan ke database (${res.status}).`, 502);
  }
}

async function rtdbPatch(path: string, updates: Record<string, unknown>): Promise<void> {
  const res = await fetch(`${STATIC_RTDB_URL}/${path}.json`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    throw new StaticApiError(`Gagal memperbarui database (${res.status}).`, 502);
  }
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeClientUser(raw: Record<string, unknown>, id: string): KurirUser {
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
        : 150000;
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
    position: String(raw.position || (role === "administrator" ? "Administrator" : "Kurir")),
    area: String(raw.area || "-"),
    joinDate: String(raw.joinDate || new Date().toISOString().slice(0, 10)),
    status: String(raw.status || "Aktif"),
    vehicle: String(raw.vehicle || ""),
    vehiclePlate: typeof raw.vehiclePlate === "string" ? raw.vehiclePlate : null,
    avatarUrl: String(raw.avatarUrl || "/logo-icon.png"),
    tarifPerJam:
      typeof raw.tarifPerJam === "number" ? raw.tarifPerJam : Math.round(dailyRate / 8),
    dailyRate,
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
    deactivatedAt: typeof raw.deactivatedAt === "string" ? raw.deactivatedAt : null,
    profileCompletedAt:
      typeof raw.profileCompletedAt === "string" ? raw.profileCompletedAt : null,
  };
}

function getYmdWib(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function calcCompleteness(u: KurirUser): number {
  const checks = [
    Boolean(u.name && u.name.trim().length >= 2),
    Boolean(u.email && u.email.includes("@")),
    Boolean(u.phone && u.phone.trim().length >= 8),
    Boolean(u.area && u.area.trim().length >= 2),
    Boolean(u.birthDate),
    Boolean(u.username),
    Boolean(u.avatarUrl && u.avatarUrl !== "/logo-icon.png"),
    Boolean(u.address && u.address.trim().length >= 5),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

async function ensureSeeded(): Promise<Record<string, KurirUser>> {
  const rawUsers = await rtdbGet<Record<string, Record<string, unknown>>>("users");
  if (rawUsers && Object.keys(rawUsers).length > 0) {
    const out: Record<string, KurirUser> = {};
    for (const [id, raw] of Object.entries(rawUsers)) {
      if (raw && typeof raw === "object") out[id] = normalizeClientUser(raw, id);
    }
    return out;
  }

  const nowIso = new Date().toISOString();
  const ymd = getYmdWib();
  const defaultHash = await sha256Hex("password123");

  const owner: KurirUser = {
    id: "usr-owner-1",
    employeeId: "OWN-0001",
    name: "Owner Operasional",
    username: "owner",
    email: "owner@kurirtrack.id",
    phone: "081100000001",
    role: "administrator",
    position: "Administrator & Fleet Operations",
    area: "Kantor Pusat",
    joinDate: ymd,
    status: "Aktif",
    vehicle: "",
    avatarUrl: "/logo-icon.png",
    tarifPerJam: 0,
    dailyRate: 0,
    statusAktif: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const kurir: KurirUser = {
    id: "usr-delvagestio",
    employeeId: "KTR-0001",
    name: "Delva Gestio",
    username: "delvagestio",
    email: "delvagestio@kurirtrack.id",
    phone: "081200000001",
    role: "kurir",
    position: "Kurir Operasional",
    area: "Area Operasional",
    joinDate: ymd,
    status: "Aktif",
    vehicle: "Motor Kecil",
    vehiclePlate: "B 1234 KTR",
    birthDate: "1996-05-12",
    avatarUrl: "/logo-icon.png",
    tarifPerJam: 18750,
    dailyRate: 150000,
    statusAktif: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await rtdbPatch("", {
    [`users/${owner.id}`]: owner,
    [`users/${kurir.id}`]: kurir,
    [`clientCredentials/${owner.id}`]: { sha256: defaultHash, updatedAt: nowIso },
    [`clientCredentials/${kurir.id}`]: { sha256: defaultHash, updatedAt: nowIso },
    slaConfig: DEFAULT_SLA,
  });

  return { [owner.id]: owner, [kurir.id]: kurir };
}

async function getCurrentUser(): Promise<KurirUser> {
  if (typeof window === "undefined") {
    throw new StaticApiError("Sesi tidak tersedia.", 401);
  }
  const uid = window.localStorage.getItem(SESSION_STORAGE_KEY);
  if (!uid) throw new StaticApiError("Sesi berakhir. Silakan login kembali.", 401);
  const users = await ensureSeeded();
  const user = users[uid];
  if (!user || !user.statusAktif) {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    throw new StaticApiError("Sesi tidak valid.", 401);
  }
  return user;
}

function buildSettings(
  courierId: string,
  sla: SlaConfig,
  raw?: Partial<CourierWorkSettings> | null,
): CourierWorkSettings {
  return {
    courierId,
    workDays:
      Array.isArray(raw?.workDays) && raw.workDays.length > 0
        ? raw.workDays
        : [1, 2, 3, 4, 5, 6],
    defaultStartTime: raw?.defaultStartTime || sla.targetMasuk || "08:00",
    defaultEndTime: raw?.defaultEndTime || sla.targetKeluar || "17:00",
    lateToleranceMinutes:
      raw?.lateToleranceMinutes !== undefined ? raw.lateToleranceMinutes : null,
    shiftProfileId: raw?.shiftProfileId ?? null,
    shiftProfileName: raw?.shiftProfileName ?? null,
    workLocation: raw?.workLocation ?? null,
    checkpoints: Array.isArray(raw?.checkpoints) ? raw.checkpoints : [],
    updatedBy: raw?.updatedBy || "system",
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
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
      mode: "firebase-rtdb",
      storage: "firebase-rtdb-spark",
    } as T;
  }

  // Auth endpoints
  if (pathOnly === "/api/kurir/auth/login" && method === "POST") {
    const identifier = String(body?.identifier || "").trim().toLowerCase();
    const password = String(body?.password || "");
    if (!identifier || !password) {
      throw new StaticApiError("Username/Email dan kata sandi wajib diisi.", 400);
    }
    const users = await ensureSeeded();
    const matched = Object.values(users).find(
      (u) =>
        u.email.toLowerCase() === identifier ||
        (u.username && u.username.toLowerCase() === identifier),
    );
    if (!matched) {
      throw new StaticApiError("Username, email, atau kata sandi salah.", 401);
    }
    if (!matched.statusAktif) {
      throw new StaticApiError("Akun Anda dinonaktifkan oleh Administrator.", 403);
    }

    const cred = await rtdbGet<{ sha256?: string }>(`clientCredentials/${matched.id}`);
    const inputHash = await sha256Hex(password);
    const valid = cred?.sha256
      ? cred.sha256 === inputHash
      : password === "password123";
    if (!valid) {
      throw new StaticApiError("Username, email, atau kata sandi salah.", 401);
    }
    if (!cred?.sha256) {
      await rtdbPut(`clientCredentials/${matched.id}`, {
        sha256: inputHash,
        updatedAt: new Date().toISOString(),
      });
    }
    window.localStorage.setItem(SESSION_STORAGE_KEY, matched.id);
    return { user: matched } as T;
  }

  if (pathOnly === "/api/kurir/auth/logout" && method === "POST") {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    return { ok: true } as T;
  }

  if (pathOnly === "/api/kurir/auth/me" && method === "GET") {
    const user = await getCurrentUser();
    return { user } as T;
  }

  if (pathOnly === "/api/kurir/auth/register" && method === "POST") {
    const users = await ensureSeeded();
    const email = String(body?.email || "").trim().toLowerCase();
    const phone = String(body?.phone || "").trim();
    const username = String(body?.username || "").trim().toLowerCase();
    const password = String(body?.password || "");
    if (!email || !phone || !username || password.length < 6) {
      throw new StaticApiError("Lengkapi seluruh data pendaftaran dengan benar.", 400);
    }
    if (Object.values(users).some((u) => u.email.toLowerCase() === email)) {
      throw new StaticApiError("Email sudah terdaftar.", 409);
    }
    if (Object.values(users).some((u) => u.username?.toLowerCase() === username)) {
      throw new StaticApiError("Username sudah terdaftar.", 409);
    }

    const nowIso = new Date().toISOString();
    const count = Object.values(users).filter((u) => u.role === "kurir").length;
    const id = `u-kurir-${Date.now().toString(36)}`;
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
      joinDate: getYmdWib(),
      status: "Aktif",
      statusAktif: true,
      vehicle: String(body?.vehicle || ""),
      vehiclePlate:
        typeof body?.vehiclePlate === "string" ? body.vehiclePlate : null,
      address: typeof body?.address === "string" ? body.address : null,
      birthDate: typeof body?.birthDate === "string" ? body.birthDate : null,
      emergencyContact:
        (body?.emergencyContact as { name: string; phone: string } | null) ?? null,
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
  const sla = { ...DEFAULT_SLA, ...((await rtdbGet<Partial<SlaConfig>>("slaConfig")) || {}) };

  if (pathOnly === "/api/kurir/profile" && method === "PATCH") {
    const users = await ensureSeeded();
    const nextEmail =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : actor.email;
    const nextUsername =
      typeof body?.username === "string"
        ? body.username.trim().toLowerCase()
        : actor.username;

    if (
      nextEmail !== actor.email.toLowerCase() &&
      Object.values(users).some((u) => u.id !== actor.id && u.email.toLowerCase() === nextEmail)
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
          : actor.vehiclePlate ?? null,
      address:
        body?.address !== undefined
          ? (body.address as string | null)
          : actor.address ?? null,
      birthDate:
        body?.birthDate !== undefined
          ? (body.birthDate as string | null)
          : actor.birthDate ?? null,
      emergencyContact:
        body?.emergencyContact !== undefined
          ? (body.emergencyContact as { name: string; phone: string } | null)
          : actor.emergencyContact ?? null,
      avatarUrl:
        typeof body?.avatarUrl === "string" ? body.avatarUrl : actor.avatarUrl,
      updatedAt: new Date().toISOString(),
    };

    await rtdbPut(`users/${actor.id}`, updated);
    return { user: updated, completenessPct: calcCompleteness(updated) } as T;
  }

  if (pathOnly === "/api/kurir/profile/change-password" && method === "POST") {
    const currentPassword = String(body?.currentPassword || "");
    const newPassword = String(body?.newPassword || "");
    const cred = await rtdbGet<{ sha256?: string }>(`clientCredentials/${actor.id}`);
    const curHash = await sha256Hex(currentPassword);
    const ok = cred?.sha256 ? cred.sha256 === curHash : currentPassword === "password123";
    if (!ok) throw new StaticApiError("Kata sandi saat ini salah.", 400);
    await rtdbPut(`clientCredentials/${actor.id}`, {
      sha256: await sha256Hex(newPassword),
      updatedAt: new Date().toISOString(),
    });
    return { ok: true } as T;
  }

  if (pathOnly === "/api/kurir/sla-config" && method === "PUT") {
    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
    const updated: SlaConfig = {
      ...sla,
      ...(body as Partial<SlaConfig>),
      updatedAt: new Date().toISOString(),
      updatedBy: actor.id,
    };
    await rtdbPut("slaConfig", updated);
    return { slaConfig: updated } as T;
  }

  if (pathOnly === "/api/kurir/attendance" && method === "GET") {
    const [rawAtt, rawDaily] = await Promise.all([
      rtdbGet<Record<string, AttendanceRecord>>("attendance"),
      rtdbGet<Record<string, Record<string, DailySummaryRecord>>>("dailySummary"),
    ]);
    const startDate = params.get("startDate") || "";
    const endDate = params.get("endDate") || "";
    const courierFilter = params.get("courierId") || "";
    const records: EnrichedAttendanceRecord[] = Object.values(rawAtt || {})
      .filter((r) => r && typeof r === "object")
      .filter((r) => (isAdmin ? (!courierFilter || r.userId === courierFilter) : r.userId === actor.id))
      .filter((r) => (!startDate || r.date >= startDate) && (!endDate || r.date <= endDate))
      .sort((a, b) => (b.clockInAt || "").localeCompare(a.clockInAt || ""))
      .map((r) => ({ ...r, courierPhone: actor.phone }));

    const todaySummary: Record<string, DailySummaryRecord> = rawDaily?.[getYmdWib()] || {};
    return { records, slaConfig: sla, dailySummary: todaySummary } as T;
  }

  if (
    (pathOnly === "/api/kurir/attendance/clock-in" ||
      pathOnly === "/api/kurir/attendance/clock-out") &&
    method === "POST"
  ) {
    const isOut = pathOnly.endsWith("clock-out");
    const rawSettings = await rtdbGet<Partial<CourierWorkSettings>>(
      `courierSettings/${actor.id}`,
    );
    const settings = buildSettings(actor.id, sla, rawSettings);
    const lat = Number(body?.lat);
    const lng = Number(body?.lng);
    const accuracy = Number(body?.accuracy ?? 15);
    const locCheck = verifyAttendanceLocation({
      lat,
      lng,
      accuracy,
      purpose: isOut ? "clock-out" : "clock-in",
      checkpoints: settings.checkpoints,
      workLocation: settings.workLocation,
    });

    const nowIso = new Date().toISOString();
    const today = getYmdWib();
    const rawAtt = (await rtdbGet<Record<string, AttendanceRecord>>("attendance")) || {};

    if (!isOut) {
      const open = Object.values(rawAtt).find((r) => r.userId === actor.id && !r.clockOutAt);
      if (open) throw new StaticApiError("Anda masih memiliki shift aktif.", 409);

      const deadlineMin =
        parseHmToMinutes(settings.defaultStartTime || sla.clockInDeadline || "08:00") +
        (settings.lateToleranceMinutes ?? sla.lateToleranceMinutes ?? 15);
      const clockInMin = getWibMinutesFromIso(nowIso);
      const isLate = clockInMin > deadlineMin;
      const slaStatus = isLate ? "late" : "on_time";
      const lateMinutes = Math.max(0, clockInMin - deadlineMin);
      const dailyFee = (actor.dailyRate || sla.dailyRate) + (isLate ? 0 : sla.onTimeIncentive);

      const attId = `att-${Date.now().toString(36)}-${actor.id.slice(-4)}`;
      const rec: AttendanceRecord = {
        id: attId,
        userId: actor.id,
        courierName: actor.name,
        employeeId: actor.employeeId,
        area: actor.area,
        date: today,
        clockInAt: nowIso,
        clockInLat: lat,
        clockInLng: lng,
        clockInAccuracy: accuracy,
        clockInAddress: String(body?.addressLabel || locCheck.checkpointName || actor.area),
        clockInPhoto: String(body?.photoDataUrl || ""),
        clockOutAt: null,
        clockOutLat: null,
        clockOutLng: null,
        clockOutAccuracy: null,
        clockOutAddress: null,
        clockOutPhoto: null,
        durationHours: null,
        slaStatus,
        lateMinutes,
        dailyFee,
        note: typeof body?.locationNote === "string" ? body.locationNote : null,
        checkpointId: locCheck.checkpointId,
        checkpointName: locCheck.checkpointName,
        distanceMeters: locCheck.distanceMeters,
        locationStatus: locCheck.locationStatus,
      };
      await rtdbPut(`attendance/${attId}`, rec);
      return { record: rec } as T;
    } else {
      const open = Object.values(rawAtt).find((r) => r.userId === actor.id && !r.clockOutAt);
      if (!open) throw new StaticApiError("Tidak ada shift aktif untuk Clock-Out.", 409);
      const durationHours = Number(
        Math.max(
          0.01,
          (Date.now() - new Date(open.clockInAt).getTime()) / 3_600_000,
        ).toFixed(2),
      );
      const updated: AttendanceRecord = {
        ...open,
        clockOutAt: nowIso,
        clockOutLat: lat,
        clockOutLng: lng,
        clockOutAccuracy: accuracy,
        clockOutAddress: String(body?.addressLabel || locCheck.checkpointName || actor.area),
        clockOutPhoto: String(body?.photoDataUrl || ""),
        durationHours,
        clockOutCheckpointId: locCheck.checkpointId,
        clockOutCheckpointName: locCheck.checkpointName,
        clockOutDistanceMeters: locCheck.distanceMeters,
        clockOutLocationStatus: locCheck.locationStatus,
      };
      await rtdbPut(`attendance/${open.id}`, updated);
      return { record: updated } as T;
    }
  }

  if (pathOnly === "/api/kurir/checkpoints") {
    const rawLogs = (await rtdbGet<Record<string, CheckpointLogRecord>>("checkpointLogs")) || {};
    if (method === "GET") {
      const logs = Object.values(rawLogs)
        .filter((l) => isAdmin || l.userId === actor.id)
        .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
      return { logs } as T;
    }
    if (method === "POST") {
      const nowIso = new Date().toISOString();
      const id = `cp-${Date.now().toString(36)}`;
      const log: CheckpointLogRecord = {
        id,
        userId: actor.id,
        courierName: actor.name,
        employeeId: actor.employeeId,
        area: actor.area,
        date: getYmdWib(),
        capturedAt: nowIso,
        lat: Number(body?.lat),
        lng: Number(body?.lng),
        accuracy: Number(body?.accuracy ?? 15),
        locationLabel: String(body?.locationLabel || actor.area),
        note: typeof body?.note === "string" ? body.note : null,
        photoDataUrl: String(body?.photoDataUrl || ""),
      };
      await rtdbPut(`checkpointLogs/${id}`, log);
      return { log } as T;
    }
  }

  if (pathOnly === "/api/kurir/schedules/my" && method === "GET") {
    const [rawSettings, rawSchedules, rawLeaves] = await Promise.all([
      rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${actor.id}`),
      rtdbGet<Record<string, ShiftScheduleRecord>>("shiftSchedules"),
      rtdbGet<Record<string, LeaveItem>>("leaveRequests"),
    ]);
    const settings = buildSettings(actor.id, sla, rawSettings);
    const today = getYmdWib();
    const myLeaves = Object.values(rawLeaves || {}).filter(
      (l) => l.courierId === actor.id && l.status === "approved",
    );
    const todayLeave = myLeaves.find((l) => l.startDate <= today && l.endDate >= today) || null;
    const myShifts = Object.values(rawSchedules || {}).filter(
      (s) => s.courierId === actor.id && s.status !== "cancelled",
    );
    const todayShift = myShifts.find((s) => s.date === today) || null;

    return {
      defaultShift: {
        label: `Shift ${actor.area}`,
        area: actor.area,
        startTime: settings.defaultStartTime,
        endTime: settings.defaultEndTime,
        toleranceMinutes: settings.lateToleranceMinutes ?? sla.lateToleranceMinutes,
      },
      today: {
        date: today,
        status: todayLeave ? "on_leave" : todayShift ? "scheduled" : "scheduled",
        shift: todayShift
          ? {
              id: todayShift.id,
              area: actor.area,
              startTime: todayShift.startTime,
              endTime: todayShift.endTime,
              toleranceMinutes: todayShift.toleranceMinutes,
              note: todayShift.note ?? null,
            }
          : {
              id: "default",
              area: actor.area,
              startTime: settings.defaultStartTime,
              endTime: settings.defaultEndTime,
              toleranceMinutes: settings.lateToleranceMinutes ?? sla.lateToleranceMinutes,
              note: null,
            },
        leave: todayLeave,
      },
      upcoming: myShifts.filter((s) => s.date > today),
      workLocation: settings.workLocation,
      checkpoints: settings.checkpoints,
    } as T;
  }

  if (pathOnly === "/api/kurir/leaves" || pathOnly === "/api/kurir/leaves/pending") {
    const rawLeaves = (await rtdbGet<Record<string, LeaveItem>>("leaveRequests")) || {};
    if (method === "GET") {
      const list = Object.values(rawLeaves)
        .filter((l) =>
          pathOnly.endsWith("/pending")
            ? isAdmin && l.status === "pending"
            : isAdmin || l.courierId === actor.id,
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        requests: list,
        pendingCount: list.filter((l) => l.status === "pending").length,
      } as T;
    }
    if (method === "POST") {
      const nowIso = new Date().toISOString();
      const id = `lv-${Date.now().toString(36)}`;
      const item: LeaveItem = {
        id,
        courierId: actor.id,
        courierName: actor.name,
        employeeId: actor.employeeId,
        area: actor.area,
        startDate: String(body?.startDate || getYmdWib()),
        endDate: String(body?.endDate || getYmdWib()),
        type: (body?.type as LeaveItem["type"]) || "izin",
        reason: String(body?.reason || ""),
        status: "pending",
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await rtdbPut(`leaveRequests/${id}`, item);
      return { request: item } as T;
    }
  }

  if (pathOnly.startsWith("/api/kurir/leaves/")) {
    const parts = pathOnly.split("/");
    const reqId = decodeURIComponent(parts[4] || "");
    const raw = await rtdbGet<LeaveItem>(`leaveRequests/${reqId}`);
    if (!raw) throw new StaticApiError("Pengajuan tidak ditemukan.", 404);
    if (parts[5] === "cancel" && method === "POST") {
      const updated: LeaveItem = { ...raw, status: "cancelled", updatedAt: new Date().toISOString() };
      await rtdbPut(`leaveRequests/${reqId}`, updated);
      return { request: updated } as T;
    }
    if (method === "PATCH") {
      if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
      const updated: LeaveItem = {
        ...raw,
        status: (body?.decision as LeaveItem["status"]) || "approved",
        reviewedBy: actor.name,
        reviewedAt: new Date().toISOString(),
        reviewNote: typeof body?.reviewNote === "string" ? body.reviewNote : null,
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`leaveRequests/${reqId}`, updated);
      return { request: updated } as T;
    }
    return { request: raw } as T;
  }

  if (pathOnly === "/api/kurir/couriers") {
    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
    const [users, allSettings] = await Promise.all([
      ensureSeeded(),
      rtdbGet<Record<string, Partial<CourierWorkSettings>>>("courierSettings"),
    ]);

    if (method === "GET") {
      const includeInactive = params.get("includeInactive") !== "false";
      const list: ManagedCourierAccount[] = Object.values(users)
        .filter((u) => includeInactive || u.statusAktif)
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
          profileCompletenessPct: calcCompleteness(u),
          dailyRate: u.dailyRate,
          mustChangePassword: Boolean(u.mustChangePassword),
          settings: buildSettings(u.id, sla, allSettings?.[u.id]),
        }));
      return {
        couriers: list,
        summary: {
          total: list.length,
          active: list.filter((c) => c.active).length,
          inactive: list.filter((c) => !c.active).length,
          withWorkLocation: list.filter((c) => Boolean(c.settings.workLocation)).length,
          withCheckpoints: list.filter((c) => c.settings.checkpoints.length > 0).length,
        },
      } as T;
    }

    if (method === "POST") {
      const nowIso = new Date().toISOString();
      const id = `u-kurir-${Date.now().toString(36)}`;
      const count = Object.values(users).filter((u) => u.role === "kurir").length;
      const employeeId = `KRR-${String(count + 1).padStart(3, "0")}`;
      const role: UserRole = body?.role === "administrator" ? "administrator" : "kurir";
      const fullName =
        [body?.firstName, body?.middleName, body?.lastName]
          .map((v) => (typeof v === "string" ? v.trim() : ""))
          .filter(Boolean)
          .join(" ") || String(body?.name || "Pengguna Baru");

      const newUser: KurirUser = {
        id,
        employeeId,
        name: fullName,
        username: String(body?.username || employeeId.toLowerCase()),
        email: String(body?.email || "").toLowerCase(),
        phone: String(body?.phone || ""),
        role,
        position: role === "administrator" ? "Administrator" : "Kurir Pengiriman",
        area: String(body?.area || "Area Operasional"),
        joinDate: getYmdWib(),
        status: "Aktif",
        statusAktif: true,
        vehicle: String(body?.vehicle || ""),
        vehiclePlate:
          typeof body?.vehiclePlate === "string" ? body.vehiclePlate : null,
        birthDate: typeof body?.birthDate === "string" ? body.birthDate : null,
        address: typeof body?.address === "string" ? body.address : null,
        avatarUrl: "/logo-icon.png",
        tarifPerJam: 18750,
        dailyRate: role === "administrator" ? 0 : 150000,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const settings = buildSettings(id, sla, body as Partial<CourierWorkSettings>);
      await rtdbPatch("", {
        [`users/${id}`]: newUser,
        [`courierSettings/${id}`]: settings,
        [`clientCredentials/${id}`]: {
          sha256: await sha256Hex(String(body?.temporaryPassword || "password123")),
          updatedAt: nowIso,
        },
      });
      return {
        courier: {
          ...newUser,
          username: newUser.username || employeeId.toLowerCase(),
          active: true,
          deactivatedAt: null,
          profileCompletenessPct: calcCompleteness(newUser),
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
    const users = await ensureSeeded();
    const target = users[cid];
    if (!target) throw new StaticApiError("Akun tidak ditemukan.", 404);
    const rawSet = await rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${cid}`);
    const settings = buildSettings(cid, sla, rawSet);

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
        phone: typeof body?.phone === "string" ? body.phone.trim() : target.phone,
        role: nextRole,
        area: typeof body?.area === "string" ? body.area.trim() : target.area,
        vehicle:
          typeof body?.vehicle === "string" ? body.vehicle.trim() : target.vehicle,
        vehiclePlate:
          body?.vehiclePlate !== undefined
            ? (body.vehiclePlate as string | null)
            : target.vehiclePlate ?? null,
        birthDate:
          body?.birthDate !== undefined
            ? (body.birthDate as string | null)
            : target.birthDate ?? null,
        dailyRate:
          typeof body?.dailyRate === "number" ? body.dailyRate : target.dailyRate,
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`users/${cid}`, updated);
      return {
        courier: {
          ...updated,
          username: updated.username || updated.employeeId.toLowerCase(),
          active: updated.statusAktif,
          deactivatedAt: updated.deactivatedAt ?? null,
          profileCompletenessPct: calcCompleteness(updated),
          settings,
        },
      } as T;
    }

    if (sub === "settings" && method === "PUT") {
      const nextSettings: CourierWorkSettings = {
        ...settings,
        ...(body as Partial<CourierWorkSettings>),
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
          profileCompletenessPct: calcCompleteness(target),
          settings: nextSettings,
        },
      } as T;
    }

    if (sub === "location" && method === "PUT") {
      const nextSettings: CourierWorkSettings = {
        ...settings,
        workLocation: (body as CourierWorkLocation | null) ?? null,
        updatedBy: actor.id,
        updatedAt: new Date().toISOString(),
      };
      await rtdbPut(`courierSettings/${cid}`, nextSettings);
      return { workLocation: nextSettings.workLocation } as T;
    }

    if (sub === "checkpoints" && method === "POST") {
      const cp: CourierCheckpoint = {
        id: `cp_${Date.now().toString(36)}`,
        name: String(body?.name || "Checkpoint"),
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
      return { ok: true } as T;
    }

    if (sub === "reset-password" && method === "POST") {
      await rtdbPut(`clientCredentials/${cid}`, {
        sha256: await sha256Hex(String(body?.temporaryPassword || "password123")),
        updatedAt: new Date().toISOString(),
      });
      return { ok: true } as T;
    }
  }

  if (pathOnly === "/api/kurir/compliance" && method === "GET") {
    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
    const date = params.get("date") || getYmdWib();
    const [users, allSettings, rawAtt, rawSchedules, rawLeaves] = await Promise.all([
      ensureSeeded(),
      rtdbGet<Record<string, Partial<CourierWorkSettings>>>("courierSettings"),
      rtdbGet<Record<string, AttendanceRecord>>("attendance"),
      rtdbGet<Record<string, ShiftScheduleRecord>>("shiftSchedules"),
      rtdbGet<Record<string, LeaveItem>>("leaveRequests"),
    ]);
    const couriers = Object.values(users).filter((u) => u.role === "kurir" && u.statusAktif);
    const items = couriers.map((c) => {
      const st = buildSettings(c.id, sla, allSettings?.[c.id]);
      const sched =
        Object.values(rawSchedules || {}).find(
          (s) => s.courierId === c.id && s.date === date && s.status !== "cancelled",
        ) || null;
      const att =
        Object.values(rawAtt || {}).find((a) => a.userId === c.id && a.date === date) || null;
      const leave =
        Object.values(rawLeaves || {}).find(
          (l) =>
            l.courierId === c.id &&
            l.status === "approved" &&
            l.startDate <= date &&
            l.endDate >= date,
        ) || null;
      return evaluateCourierCompliance({
        date,
        todayYmd: getYmdWib(),
        nowMinutesWib: getWibMinutesFromIso(new Date().toISOString()),
        courier: c,
        settings: st,
        schedule: sched,
        attendance: att,
        leave,
        slaConfig: sla,
      });
    });
    return { date, items, summary: { total: items.length } } as T;
  }

  if (pathOnly === "/api/kurir/schedules" || pathOnly === "/api/kurir/shift-profiles") {
    if (!isAdmin) throw new StaticApiError("Akses ditolak.", 403);
    if (pathOnly === "/api/kurir/shift-profiles") {
      const raw = (await rtdbGet<Record<string, ShiftProfileRecord>>("shiftProfiles")) || {};
      if (method === "GET") return { profiles: Object.values(raw) } as T;
      if (method === "POST") {
        const id = `sp-${Date.now().toString(36)}`;
        const profile: ShiftProfileRecord = {
          id,
          name: String(body?.name || "Shift"),
          startTime: String(body?.startTime || "08:00"),
          endTime: String(body?.endTime || "17:00"),
          toleranceMinutes: Number(body?.toleranceMinutes ?? 15),
          workDays: Array.isArray(body?.workDays) ? (body.workDays as number[]) : [1, 2, 3, 4, 5, 6],
          description: typeof body?.description === "string" ? body.description : null,
          workLocation: (body?.workLocation as CourierWorkLocation | null) ?? null,
          createdBy: actor.id,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await rtdbPut(`shiftProfiles/${id}`, profile);
        return { profile } as T;
      }
    }
    const raw = (await rtdbGet<Record<string, ShiftScheduleRecord>>("shiftSchedules")) || {};
    if (method === "GET") {
      return { schedules: Object.values(raw), leaves: [] } as T;
    }
  }

  throw new StaticApiError(`Endpoint tidak tersedia di mode statis: ${pathOnly}`, 404);
}
