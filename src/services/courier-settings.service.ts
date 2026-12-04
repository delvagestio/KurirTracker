import "server-only";
import crypto from "node:crypto";
import {
  buildUserIndexEntries,
  DEFAULT_SHIFT_RULES,
  ensureRtdbSeeded,
  formatDateYmd,
  hashPasswordScrypt,
  normalizeLoginKey,
  normalizeUser,
  resolveActiveShiftsByUser,
  rtdbGet,
  rtdbMultiUpdate,
} from "@/lib/firebase-rtdb";
import { computeProfileCompletenessPct } from "@/lib/domain/user-domain";
import { hasPermission } from "@/lib/permissions";
import { createAuditLogEntry } from "@/services/auth.service";
import type {
  CourierCheckpoint,
  CourierWorkSettings,
  ManagedCourierAccount,
} from "@/types/courier-settings";
import type {
  ActiveShiftRecord,
  CredentialRecord,
  KurirUser,
  RtdbSchema,
  SafeKurirUser,
  SessionRecord,
  UserIndexEntry,
} from "@/types/kurir";
import type {
  CreateCourierInput,
  ResetCourierPasswordInput,
  UpdateCourierSettingsInput,
  UpdateCourierStatusInput,
  UpdateManagedCourierProfileInput,
} from "@/validators/kurir";

const DEFAULT_WORK_DAYS = [1, 2, 3, 4, 5, 6]; // Senin - Sabtu

export { computeProfileCompletenessPct };

export function buildDefaultWorkSettings(
  courierId: string,
  raw?: Partial<CourierWorkSettings> | null,
): CourierWorkSettings {
  const defaultStartTime =
    raw?.defaultStartTime || DEFAULT_SHIFT_RULES.startTime;
  const defaultEndTime = raw?.defaultEndTime || DEFAULT_SHIFT_RULES.endTime;
  const defaultTol =
    typeof raw?.lateToleranceMinutes === "number"
      ? raw.lateToleranceMinutes
      : DEFAULT_SHIFT_RULES.lateToleranceMinutes;

  const workDays =
    Array.isArray(raw?.workDays) && raw.workDays.length > 0
      ? [...new Set(raw.workDays)].sort((a, b) => a - b)
      : DEFAULT_WORK_DAYS;

  const checkpoints: CourierCheckpoint[] = Array.isArray(raw?.checkpoints)
    ? raw.checkpoints
        .filter((c) => c && typeof c === "object")
        .map((c, idx) => ({
          id: c.id || `cp_${idx + 1}`,
          name: c.name || `Checkpoint ${idx + 1}`,
          lat: Number(c.lat),
          lng: Number(c.lng),
          radiusMeters: Number(c.radiusMeters) || 150,
          purpose: c.purpose || "both",
          active: c.active !== false,
        }))
    : [];

  return {
    courierId,
    shiftProfileId: raw?.shiftProfileId ?? null,
    shiftProfileName: raw?.shiftProfileName ?? null,
    workLocationProfileId:
      raw?.workLocationProfileId ?? (raw?.workLocation ? null : "all-area"),
    workLocationProfileName:
      raw?.workLocationProfileName ?? (raw?.workLocation ? null : "All Area"),
    workDays,
    defaultStartTime,
    defaultEndTime,
    lateToleranceMinutes: defaultTol,
    workLocation: raw?.workLocation ?? null,
    checkpoints,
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

function toManagedCourierAccount(
  user: KurirUser,
  rawSettings?: Partial<CourierWorkSettings> | null,
  activeShift?: ActiveShiftRecord | null,
): ManagedCourierAccount {
  return {
    id: user.id,
    name: user.name,
    username: user.username || user.employeeId.toLowerCase(),
    email: user.email,
    phone: user.phone,
    employeeId: user.employeeId,
    role: user.role,
    area: user.area || "-",
    vehicle: user.vehicle || "",
    vehiclePlate: user.vehiclePlate ?? null,
    birthDate: user.birthDate ?? null,
    address: user.address ?? null,
    avatarUrl: user.avatarUrl || "/logo-icon.png",
    active: user.statusAktif !== false,
    deactivatedAt: user.deactivatedAt ?? null,
    profileCompletenessPct: computeProfileCompletenessPct(user),
    dailyRate: user.dailyRate ?? DEFAULT_SHIFT_RULES.dailyRate,
    invoicingRate:
      typeof user.invoicingRate === "number" ? user.invoicingRate : null,
    mustChangePassword: Boolean(user.mustChangePassword),
    settings: buildDefaultWorkSettings(user.id, rawSettings),
    ...(activeShift !== undefined ? { activeShift } : {}),
  };
}

/**
 * Mengambil daftar seluruh akun kurir beserta ringkasan pengaturan kerja (khusus Owner).
 */
export async function listManagedCouriers(
  actor: SafeKurirUser,
  options: { includeInactive?: boolean; search?: string; now?: Date } = {},
): Promise<
  | {
      couriers: ManagedCourierAccount[];
      summary: {
        total: number;
        active: number;
        inactive: number;
        withWorkLocation: number;
        withCheckpoints: number;
      };
    }
  | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "read-any")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat mengelola akun kurir.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();

  const [rawUsers, rawSettings, rawShifts] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, Partial<CourierWorkSettings>>>("courierSettings"),
    rtdbGet<RtdbSchema["activeShifts"]>("activeShifts"),
  ]);

  const shiftsByUser = resolveActiveShiftsByUser(
    rawShifts,
    formatDateYmd(options.now ?? new Date()),
  );
  const includeInactive = options.includeInactive !== false;
  const q = options.search?.trim().toLowerCase() || "";

  const allCouriers: ManagedCourierAccount[] = [];
  for (const [uid, raw] of Object.entries(rawUsers || {})) {
    if (!raw || typeof raw !== "object") continue;
    const normalized = normalizeUser(raw, uid);
    if (normalized.role !== "kurir") continue;
    allCouriers.push(
      toManagedCourierAccount(
        normalized,
        rawSettings?.[normalized.id],
        shiftsByUser[normalized.id] || null,
      ),
    );
  }

  allCouriers.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return a.name.localeCompare(b.name, "id");
  });

  const summary = {
    total: allCouriers.length,
    active: allCouriers.filter((c) => c.active).length,
    inactive: allCouriers.filter((c) => !c.active).length,
    withWorkLocation: allCouriers.filter((c) =>
      Boolean(c.settings.workLocation),
    ).length,
    withCheckpoints: allCouriers.filter((c) =>
      c.settings.checkpoints.some((cp) => cp.active),
    ).length,
  };

  const filtered = allCouriers.filter((c) => {
    if (!includeInactive && !c.active) return false;
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.employeeId.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.area.toLowerCase().includes(q)
    );
  });

  return { couriers: filtered, summary };
}

/**
 * Mengambil detail satu kurir beserta pengaturan kerja lengkapnya.
 */
export async function getManagedCourierDetail(
  actor: SafeKurirUser,
  courierId: string,
): Promise<
  { courier: ManagedCourierAccount } | { error: string; status: number }
> {
  const canReadAny = hasPermission(actor.role, "couriers", "read-any");
  if (!canReadAny && actor.id !== courierId) {
    return {
      error: "Akses ditolak.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const [rawUser, rawSettings] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${courierId}`),
    rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${courierId}`),
  ]);

  if (!rawUser || typeof rawUser !== "object") {
    return { error: "Akun kurir tidak ditemukan.", status: 404 };
  }

  const user = normalizeUser(rawUser, courierId);
  return {
    courier: toManagedCourierAccount(user, rawSettings),
  };
}

/**
 * Membuat akun kurir baru oleh Owner beserta kredensial scrypt, userIndex, dan courierSettings atomik.
 */
export async function createManagedCourier(
  actor: SafeKurirUser,
  input: CreateCourierInput,
): Promise<
  { courier: ManagedCourierAccount } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat menambah akun kurir.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const [rawUsers, rawUserIndex] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, UserIndexEntry>>("userIndex"),
  ]);

  const normalizedEmail = input.email.trim().toLowerCase();
  const normalizedPhone = input.phone.trim();
  const existingCouriersCount = Object.values(rawUsers || {}).filter(
    (u) => u && typeof u === "object" && u.role === "kurir",
  ).length;
  const employeeId =
    input.employeeId?.trim().toUpperCase() ||
    `KRR-${String(existingCouriersCount + 1).padStart(3, "0")}`;
  const username =
    input.username?.trim().toLowerCase() ||
    normalizedEmail.split("@")[0]?.replace(/[^a-z0-9._-]/g, "") ||
    employeeId.toLowerCase();

  // Cek duplikasi pada userIndex
  const keysToCheck = [
    { label: "Email", key: normalizeLoginKey(normalizedEmail) },
    { label: "Nomor HP", key: normalizeLoginKey(normalizedPhone) },
    { label: "ID Karyawan", key: normalizeLoginKey(employeeId) },
  ];
  for (const item of keysToCheck) {
    if (item.key && rawUserIndex?.[item.key]) {
      return {
        error: `${item.label} sudah terdaftar pada akun lain.`,
        status: 409,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const id = `u-kurir-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
  const dailyRate = input.dailyRate ?? DEFAULT_SHIFT_RULES.dailyRate;
  const invoicingRate =
    typeof input.invoicingRate === "number" && input.invoicingRate >= 0
      ? input.invoicingRate
      : null;
  const targetRole = input.role === "administrator" ? "administrator" : "kurir";
  const firstName = input.firstName?.trim() || null;
  const middleName = input.middleName?.trim() || null;
  const lastName = input.lastName?.trim() || null;
  const fullName =
    [firstName, middleName, lastName].filter(Boolean).join(" ").trim() ||
    input.name?.trim() ||
    username;
  const vehicle = (input.vehicle || "").trim();
  const vehiclePlate = vehicle
    ? input.vehiclePlate?.trim().toUpperCase() || null
    : null;

  const newUser: KurirUser = {
    id,
    nama: fullName,
    name: fullName,
    firstName,
    middleName,
    lastName,
    username,
    email: normalizedEmail,
    noHp: normalizedPhone,
    phone: normalizedPhone,
    role: targetRole,
    peran: targetRole,
    position:
      targetRole === "administrator" ? "Administrator" : "Kurir Pengiriman",
    joinDate: nowIso.slice(0, 10),
    status: "Aktif",
    statusAktif: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    employeeId,
    area: input.area.trim(),
    vehicle,
    vehiclePlate,
    address: input.address?.trim() || null,
    birthDate: input.birthDate || null,
    emergencyContact: input.emergencyContact ?? null,
    avatarUrl: "/logo-icon.png",
    tarifPerJam: targetRole === "administrator" ? 0 : Math.round(dailyRate / 8),
    dailyRate: targetRole === "administrator" ? 0 : dailyRate,
    invoicingRate: targetRole === "administrator" ? null : invoicingRate,
    mustChangePassword: true,
    deactivatedAt: null,
  };

  const { passwordHash, salt } = await hashPasswordScrypt(
    input.temporaryPassword,
  );
  const credential: CredentialRecord = {
    userId: id,
    passwordHash,
    salt,
    algoritma: "scrypt",
    diubahPada: nowIso,
  };

  const checkpoints: CourierCheckpoint[] = (input.checkpoints || []).map(
    (cp, idx) => ({
      id: cp.id || `cp_${Date.now().toString(36)}_${idx + 1}`,
      name: cp.name.trim(),
      lat: cp.lat,
      lng: cp.lng,
      radiusMeters: cp.radiusMeters,
      purpose: cp.purpose || "both",
      active: cp.active !== false,
    }),
  );

  const initialWorkLocation = input.workLocation ?? null;
  const settings: CourierWorkSettings = {
    courierId: id,
    workLocationProfileId:
      input.workLocationProfileId !== undefined
        ? input.workLocationProfileId
        : initialWorkLocation
          ? null
          : "all-area",
    workLocationProfileName:
      input.workLocationProfileName !== undefined
        ? input.workLocationProfileName
        : initialWorkLocation
          ? null
          : "All Area",
    workDays:
      input.workDays && input.workDays.length > 0
        ? [...new Set(input.workDays)].sort((a, b) => a - b)
        : DEFAULT_WORK_DAYS,
    defaultStartTime: input.defaultStartTime || DEFAULT_SHIFT_RULES.startTime,
    defaultEndTime: input.defaultEndTime || DEFAULT_SHIFT_RULES.endTime,
    lateToleranceMinutes:
      input.lateToleranceMinutes ?? DEFAULT_SHIFT_RULES.lateToleranceMinutes,
    workLocation: initialWorkLocation,
    checkpoints,
    checkpointAreaProfileIds: Array.isArray(input.checkpointAreaProfileIds)
      ? Array.from(
          new Set(
            input.checkpointAreaProfileIds
              .map((id) => id.trim())
              .filter(Boolean),
          ),
        )
      : [],
    updatedBy: actor.id,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "courier_create",
    {
      courierId: id,
      name: newUser.name,
      employeeId: newUser.employeeId,
      email: newUser.email,
      area: newUser.area,
    },
    nowIso,
  );

  const indexEntries = buildUserIndexEntries(newUser);
  const updates: Record<string, unknown> = {
    [`users/${id}`]: newUser,
    [`credentials/${id}`]: credential,
    [`courierSettings/${id}`]: settings,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  };
  for (const [k, v] of Object.entries(indexEntries)) {
    updates[`userIndex/${k}`] = v;
  }

  await rtdbMultiUpdate(updates);

  return {
    courier: toManagedCourierAccount(newUser, settings),
  };
}

/**
 * Memperbarui profil operasional & pengaturan kerja kurir (hari kerja, jam, lokasi, checkpoint).
 */
export async function updateManagedCourierSettings(
  actor: SafeKurirUser,
  courierId: string,
  input: UpdateCourierSettingsInput,
): Promise<
  { courier: ManagedCourierAccount } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat mengubah pengaturan kurir.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const [rawUser, rawSettings, rawUserIndex] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${courierId}`),
    rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${courierId}`),
    rtdbGet<Record<string, UserIndexEntry>>("userIndex"),
  ]);

  if (!rawUser || typeof rawUser !== "object") {
    return { error: "Akun kurir tidak ditemukan.", status: 404 };
  }

  const existingUser = normalizeUser(rawUser, courierId);
  if (existingUser.role !== "kurir") {
    return {
      error: "Pengaturan kerja hanya berlaku untuk akun ber-role kurir.",
      status: 400,
    };
  }

  const currentSettings = buildDefaultWorkSettings(courierId, rawSettings);
  const nowIso = new Date().toISOString();

  // Cek jika nomor HP berubah apakah bentrok di userIndex
  const nextPhone = input.phone?.trim() || existingUser.phone;
  const oldPhoneKey = normalizeLoginKey(existingUser.phone);
  const newPhoneKey = normalizeLoginKey(nextPhone);
  if (
    newPhoneKey &&
    newPhoneKey !== oldPhoneKey &&
    rawUserIndex?.[newPhoneKey] &&
    rawUserIndex[newPhoneKey].userId !== courierId
  ) {
    return {
      error: "Nomor HP sudah digunakan oleh akun lain.",
      status: 409,
    };
  }

  const nextStartTime =
    input.defaultStartTime ?? currentSettings.defaultStartTime;
  const nextEndTime = input.defaultEndTime ?? currentSettings.defaultEndTime;
  if (nextStartTime >= nextEndTime) {
    return {
      error: "Jam selesai kerja harus lebih besar dari jam mulai kerja.",
      status: 422,
    };
  }

  const nextDailyRate = input.dailyRate ?? existingUser.dailyRate;
  const updatedUser: KurirUser = {
    ...existingUser,
    name: input.name?.trim() || existingUser.name,
    nama: input.name?.trim() || existingUser.name,
    phone: nextPhone,
    noHp: nextPhone,
    area: input.area?.trim() || existingUser.area,
    vehicle: input.vehicle?.trim() ?? existingUser.vehicle,
    dailyRate: nextDailyRate,
    tarifPerJam: Math.round(nextDailyRate / 8),
    updatedAt: nowIso,
  };

  const nextCheckpoints: CourierCheckpoint[] =
    input.checkpoints !== undefined
      ? input.checkpoints.map((cp, idx) => ({
          id: cp.id || `cp_${Date.now().toString(36)}_${idx + 1}`,
          name: cp.name.trim(),
          lat: cp.lat,
          lng: cp.lng,
          radiusMeters: cp.radiusMeters,
          purpose: cp.purpose || "both",
          active: cp.active !== false,
        }))
      : currentSettings.checkpoints;

  const nextWorkLocation =
    input.workLocationProfileId === "all-area"
      ? null
      : input.workLocation !== undefined
        ? input.workLocation
        : currentSettings.workLocation;

  const nextWorkLocationProfileId =
    input.workLocationProfileId !== undefined
      ? input.workLocationProfileId
      : input.workLocation !== undefined
        ? input.workLocation
          ? null
          : "all-area"
        : (currentSettings.workLocationProfileId ??
          (nextWorkLocation ? null : "all-area"));

  const nextWorkLocationProfileName =
    input.workLocationProfileName !== undefined
      ? input.workLocationProfileName
      : nextWorkLocationProfileId === "all-area"
        ? "All Area"
        : input.workLocation !== undefined
          ? null
          : (currentSettings.workLocationProfileName ?? null);

  const updatedSettings: CourierWorkSettings = {
    courierId,
    shiftProfileId:
      input.shiftProfileId !== undefined
        ? input.shiftProfileId
        : (currentSettings.shiftProfileId ?? null),
    shiftProfileName:
      input.shiftProfileName !== undefined
        ? input.shiftProfileName
        : (currentSettings.shiftProfileName ?? null),
    workLocationProfileId: nextWorkLocationProfileId,
    workLocationProfileName: nextWorkLocationProfileName,
    workDays:
      input.workDays !== undefined
        ? [...new Set(input.workDays)].sort((a, b) => a - b)
        : currentSettings.workDays,
    defaultStartTime: nextStartTime,
    defaultEndTime: nextEndTime,
    lateToleranceMinutes:
      input.lateToleranceMinutes !== undefined
        ? input.lateToleranceMinutes
        : currentSettings.lateToleranceMinutes,
    workLocation: nextWorkLocation,
    checkpoints: nextCheckpoints,
    checkpointAreaProfileIds:
      input.checkpointAreaProfileIds !== undefined
        ? Array.from(
            new Set(
              input.checkpointAreaProfileIds
                .map((id) => id.trim())
                .filter(Boolean),
            ),
          )
        : (currentSettings.checkpointAreaProfileIds ?? []),
    updatedBy: actor.id,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "courier_settings_update",
    {
      courierId,
      workDays: updatedSettings.workDays,
      defaultStartTime: updatedSettings.defaultStartTime,
      defaultEndTime: updatedSettings.defaultEndTime,
      hasWorkLocation: Boolean(updatedSettings.workLocation),
      checkpointsCount: updatedSettings.checkpoints.length,
    },
    nowIso,
  );

  const updates: Record<string, unknown> = {
    [`users/${courierId}`]: updatedUser,
    [`courierSettings/${courierId}`]: updatedSettings,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  };

  if (newPhoneKey !== oldPhoneKey) {
    if (oldPhoneKey) {
      updates[`userIndex/${oldPhoneKey}`] = null;
    }
    if (newPhoneKey) {
      updates[`userIndex/${newPhoneKey}`] = {
        userId: courierId,
        keyType: "phone",
        updatedAt: nowIso,
      } satisfies UserIndexEntry;
    }
  }

  await rtdbMultiUpdate(updates);

  return {
    courier: toManagedCourierAccount(updatedUser, updatedSettings),
  };
}

/**
 * Mengaktifkan atau menonaktifkan akun kurir tanpa menghapus riwayat absensi/jadwal/izin.
 * Saat dinonaktifkan, seluruh sesi aktif milik kurir langsung dicabut.
 */
export async function updateManagedCourierStatus(
  actor: SafeKurirUser,
  courierId: string,
  input: UpdateCourierStatusInput,
): Promise<
  | { courier: ManagedCourierAccount; revokedSessions: number }
  | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error:
        "Akses ditolak. Hanya Owner yang dapat mengubah status akun kurir.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const [rawUser, rawSettings, rawSessions] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${courierId}`),
    rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${courierId}`),
    rtdbGet<Record<string, SessionRecord>>("sessions"),
  ]);

  if (!rawUser || typeof rawUser !== "object") {
    return { error: "Akun kurir tidak ditemukan.", status: 404 };
  }

  const existingUser = normalizeUser(rawUser, courierId);
  if (existingUser.role !== "kurir") {
    return {
      error:
        "Tidak dapat mengubah status aktif akun non-kurir melalui endpoint ini.",
      status: 400,
    };
  }

  const nowIso = new Date().toISOString();

  const updatedUser: KurirUser = {
    ...existingUser,
    statusAktif: input.active,
    deactivatedAt: input.active ? null : nowIso,
  };

  const updates: Record<string, unknown> = {
    [`users/${courierId}`]: updatedUser,
  };

  let revokedSessions = 0;
  if (!input.active && rawSessions && typeof rawSessions === "object") {
    for (const [sid, session] of Object.entries(rawSessions)) {
      if (session && session.userId === courierId) {
        updates[`sessions/${sid}`] = null;
        revokedSessions += 1;
      }
    }
  }

  const auditEntry = createAuditLogEntry(
    actor.id,
    input.active ? "courier_activate" : "courier_deactivate",
    {
      courierId,
      active: input.active,
      reason: input.reason || null,
      revokedSessions,
    },
    nowIso,
  );
  updates[`auditLog/${auditEntry.id}`] = auditEntry;

  await rtdbMultiUpdate(updates);

  return {
    courier: toManagedCourierAccount(updatedUser, rawSettings),
    revokedSessions,
  };
}

/**
 * Mereset kata sandi kurir oleh Owner dengan sandi sementara baru (scrypt) + mencabut sesi aktif.
 */
export async function resetManagedCourierPassword(
  actor: SafeKurirUser,
  courierId: string,
  input: ResetCourierPasswordInput,
): Promise<
  | { courierId: string; mustChangePassword: boolean; revokedSessions: number }
  | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat mereset kata sandi kurir.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const [rawUser, rawSessions] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${courierId}`),
    rtdbGet<Record<string, SessionRecord>>("sessions"),
  ]);

  if (!rawUser || typeof rawUser !== "object") {
    return { error: "Akun kurir tidak ditemukan.", status: 404 };
  }

  const existingUser = normalizeUser(rawUser, courierId);
  if (existingUser.role !== "kurir") {
    return {
      error: "Reset sandi sementara hanya berlaku untuk akun kurir.",
      status: 400,
    };
  }

  const nowIso = new Date().toISOString();
  const { passwordHash, salt } = await hashPasswordScrypt(
    input.temporaryPassword,
  );

  const credential: CredentialRecord = {
    userId: courierId,
    passwordHash,
    salt,
    algoritma: "scrypt",
    diubahPada: nowIso,
  };

  const mustChangePassword = input.mustChangePassword !== false;
  const updatedUser: KurirUser = {
    ...existingUser,
    mustChangePassword,
    updatedAt: nowIso,
  };

  const updates: Record<string, unknown> = {
    [`users/${courierId}`]: updatedUser,
    [`credentials/${courierId}`]: credential,
  };

  let revokedSessions = 0;
  if (rawSessions && typeof rawSessions === "object") {
    for (const [sid, session] of Object.entries(rawSessions)) {
      if (session && session.userId === courierId) {
        updates[`sessions/${sid}`] = null;
        revokedSessions += 1;
      }
    }
  }

  const auditEntry = createAuditLogEntry(
    actor.id,
    "password_reset_complete",
    {
      courierId,
      initiatedBy: "owner",
      mustChangePassword,
      revokedSessions,
    },
    nowIso,
  );
  updates[`auditLog/${auditEntry.id}`] = auditEntry;

  await rtdbMultiUpdate(updates);

  return {
    courierId,
    mustChangePassword,
    revokedSessions,
  };
}

/**
 * Memperbarui data identitas akun kurir (nama, username, email, nomor HP, area, kendaraan, tarif) oleh Owner.
 */
export async function updateManagedCourierProfile(
  actor: SafeKurirUser,
  courierId: string,
  input: UpdateManagedCourierProfileInput,
): Promise<
  { courier: ManagedCourierAccount } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat mengubah data akun kurir.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const [rawUser, rawSettings, rawUserIndex] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${courierId}`),
    rtdbGet<Partial<CourierWorkSettings>>(`courierSettings/${courierId}`),
    rtdbGet<Record<string, UserIndexEntry>>("userIndex"),
  ]);

  if (!rawUser || typeof rawUser !== "object") {
    return { error: "Akun kurir tidak ditemukan.", status: 404 };
  }

  const existingUser = normalizeUser(rawUser, courierId);

  const nextEmployeeId =
    input.employeeId?.trim().toUpperCase() || existingUser.employeeId;
  const nextEmail = input.email?.trim().toLowerCase() || existingUser.email;
  const nextPhone = input.phone?.trim() || existingUser.phone;
  const nextUsername =
    input.username?.trim().toLowerCase() || existingUser.username;

  const conflictChecks = [
    { label: "ID Karyawan", key: normalizeLoginKey(nextEmployeeId) },
    { label: "Email", key: normalizeLoginKey(nextEmail) },
    { label: "Nomor HP", key: normalizeLoginKey(nextPhone) },
    { label: "Username", key: normalizeLoginKey(nextUsername ?? "") },
  ];
  for (const item of conflictChecks) {
    if (
      item.key &&
      rawUserIndex?.[item.key] &&
      rawUserIndex[item.key].userId !== courierId
    ) {
      return {
        error: `${item.label} sudah digunakan oleh akun lain.`,
        status: 409,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const nextDailyRate = input.dailyRate ?? existingUser.dailyRate;
  const nextInvoicingRate =
    input.invoicingRate !== undefined
      ? input.invoicingRate
      : (existingUser.invoicingRate ?? null);
  const nextName = input.name?.trim() || existingUser.name;
  const nextRole = input.role ?? existingUser.role;
  const nextVehicle =
    input.vehicle !== undefined ? input.vehicle.trim() : existingUser.vehicle;
  const nextVehiclePlate =
    nextVehicle && nextVehicle !== "-"
      ? input.vehiclePlate !== undefined
        ? input.vehiclePlate?.trim().toUpperCase() || null
        : (existingUser.vehiclePlate ?? null)
      : null;

  const updatedUser: KurirUser = {
    ...existingUser,
    employeeId: nextEmployeeId,
    idKaryawan: nextEmployeeId,
    name: nextName,
    nama: nextName,
    username: nextUsername,
    email: nextEmail,
    phone: nextPhone,
    noHp: nextPhone,
    role: nextRole,
    peran: nextRole,
    area: input.area?.trim() || existingUser.area,
    vehicle: nextVehicle,
    vehiclePlate: nextVehiclePlate,
    address:
      input.address !== undefined
        ? input.address
        : (existingUser.address ?? null),
    birthDate:
      input.birthDate !== undefined
        ? input.birthDate
        : (existingUser.birthDate ?? null),
    emergencyContact:
      input.emergencyContact !== undefined
        ? input.emergencyContact
        : (existingUser.emergencyContact ?? null),
    position:
      input.position?.trim() ||
      (nextRole === "administrator" ? "Administrator" : existingUser.position),
    dailyRate: nextDailyRate,
    invoicingRate: nextRole === "administrator" ? null : nextInvoicingRate,
    tarifPerJam: Math.round(nextDailyRate / 8),
    updatedAt: nowIso,
  };

  const oldKeys = Object.keys(buildUserIndexEntries(existingUser, nowIso));
  const newIndexEntries = buildUserIndexEntries(updatedUser, nowIso);
  const updates: Record<string, unknown> = {
    [`users/${courierId}`]: updatedUser,
  };

  for (const oldKey of oldKeys) {
    if (!(oldKey in newIndexEntries)) {
      updates[`userIndex/${oldKey}`] = null;
    }
  }
  for (const [k, entry] of Object.entries(newIndexEntries)) {
    updates[`userIndex/${k}`] = entry;
  }

  const auditEntry = createAuditLogEntry(
    actor.id,
    "courier_profile_update",
    {
      courierId,
      employeeId: updatedUser.employeeId,
      name: updatedUser.name,
      email: updatedUser.email,
      phone: updatedUser.phone,
      area: updatedUser.area,
    },
    nowIso,
  );
  updates[`auditLog/${auditEntry.id}`] = auditEntry;

  await rtdbMultiUpdate(updates);

  return {
    courier: toManagedCourierAccount(updatedUser, rawSettings),
  };
}

/**
 * Menghapus akun kurir secara permanen dari users, credentials, userIndex, sessions, dan courierSettings.
 * Riwayat absensi historis tetap dipertahankan untuk keperluan audit dan laporan.
 */
export async function deleteManagedCourier(
  actor: SafeKurirUser,
  courierId: string,
): Promise<
  { ok: true; deletedCourierId: string } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat menghapus akun kurir.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const [rawUser, rawUserIndex, rawSessions] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${courierId}`),
    rtdbGet<Record<string, UserIndexEntry>>("userIndex"),
    rtdbGet<Record<string, SessionRecord>>("sessions"),
  ]);

  if (!rawUser || typeof rawUser !== "object") {
    return { error: "Akun kurir tidak ditemukan.", status: 404 };
  }

  const existingUser = normalizeUser(rawUser, courierId);
  if (existingUser.role !== "kurir") {
    return {
      error: "Hanya akun ber-role kurir yang dapat dihapus.",
      status: 400,
    };
  }

  const nowIso = new Date().toISOString();
  const updates: Record<string, unknown> = {
    [`users/${courierId}`]: null,
    [`credentials/${courierId}`]: null,
    [`courierSettings/${courierId}`]: null,
  };

  if (rawUserIndex && typeof rawUserIndex === "object") {
    for (const [key, entry] of Object.entries(rawUserIndex)) {
      if (entry && entry.userId === courierId) {
        updates[`userIndex/${key}`] = null;
      }
    }
  }

  if (rawSessions && typeof rawSessions === "object") {
    for (const [sid, session] of Object.entries(rawSessions)) {
      if (session && session.userId === courierId) {
        updates[`sessions/${sid}`] = null;
      }
    }
  }

  const auditEntry = createAuditLogEntry(
    actor.id,
    "courier_deleted",
    {
      courierId,
      name: existingUser.name,
      employeeId: existingUser.employeeId,
      email: existingUser.email,
    },
    nowIso,
  );
  updates[`auditLog/${auditEntry.id}`] = auditEntry;

  await rtdbMultiUpdate(updates);

  return { ok: true, deletedCourierId: courierId };
}
