import "server-only";
import crypto from "node:crypto";
import {
  buildUserIndexEntries,
  DEFAULT_SHIFT_RULES,
  ensureRtdbSeeded,
  hashPasswordScrypt,
  normalizeLoginKey,
  normalizeUser,
  rtdbGet,
  rtdbMultiUpdate,
  rtdbQueryByChildEqual,
  sanitizeUserForActor,
  verifyPasswordScrypt,
} from "@/lib/firebase-rtdb";
import {
  isEmailDeliveryConfigured,
  sendPasswordResetEmail,
} from "@/lib/mailer";
import {
  createAuditLogEntry,
  hashSessionToken,
  loginWithCredentials,
  type LoginResult,
} from "@/services/auth.service";
import { computeProfileCompletenessPct } from "@/services/courier-settings.service";
import type { CourierWorkSettings } from "@/types/courier-settings";
import type {
  CredentialRecord,
  KurirUser,
  PasswordResetTokenRecord,
  SafeKurirUser,
  SessionRecord,
  UserIndexEntry,
} from "@/types/kurir";
import type {
  ChangePasswordInput,
  RegisterCourierInput,
  UpdateProfileInput,
} from "@/validators/kurir";

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 menit

/**
 * Mendaftarkan akun kurir mandiri dengan pemeriksaan keunikan email/HP
 * dan membuat sesi login otomatis (cookie HttpOnly).
 */
export async function registerCourierAccount(
  input: RegisterCourierInput,
  meta?: { userAgent?: string },
): Promise<LoginResult | { error: string; status: number }> {
  await ensureRtdbSeeded();

  const [rawUsers, rawUserIndex] = await Promise.all([
    rtdbGet<Record<string, Record<string, unknown>>>("users"),
    rtdbGet<Record<string, UserIndexEntry | string>>("userIndex"),
  ]);

  const normalizedEmail = input.email.trim().toLowerCase();
  const normalizedPhone = input.phone.trim();
  const requestedUsername = input.username?.trim().toLowerCase();
  const emailKey = normalizeLoginKey(normalizedEmail);
  const phoneKey = normalizeLoginKey(normalizedPhone);
  const requestedUsernameKey = requestedUsername
    ? normalizeLoginKey(requestedUsername)
    : "";

  if (emailKey && rawUserIndex?.[emailKey]) {
    return {
      error: "Email sudah terdaftar. Silakan masuk atau gunakan email lain.",
      status: 409,
    };
  }
  if (phoneKey && rawUserIndex?.[phoneKey]) {
    return {
      error: "Nomor HP sudah terdaftar. Silakan masuk atau gunakan nomor lain.",
      status: 409,
    };
  }
  if (requestedUsernameKey && rawUserIndex?.[requestedUsernameKey]) {
    return {
      error: "Username sudah terdaftar. Silakan gunakan username lain.",
      status: 409,
    };
  }

  const existingCouriers = Object.values(rawUsers || {}).filter(
    (u) => u && typeof u === "object" && u.role === "kurir",
  ).length;

  const nowIso = new Date().toISOString();
  const id = `u-kurir-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
  const employeeId = `KRR-${String(existingCouriers + 101).padStart(3, "0")}`;
  const baseUsername =
    requestedUsername ||
    normalizedEmail.split("@")[0]?.replace(/[^a-z0-9._-]/g, "") ||
    employeeId.toLowerCase();
  const usernameKey = normalizeLoginKey(baseUsername);
  const username =
    usernameKey && !rawUserIndex?.[usernameKey]
      ? baseUsername
      : `${baseUsername}.${crypto.randomBytes(2).toString("hex")}`;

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

  const dailyRate = DEFAULT_SHIFT_RULES.dailyRate;
  const newUser: KurirUser = {
    id,
    employeeId,
    name: fullName,
    nama: fullName,
    firstName,
    middleName,
    lastName,
    username,
    email: normalizedEmail,
    phone: normalizedPhone,
    noHp: normalizedPhone,
    role: "kurir",
    peran: "kurir",
    position: "Kurir Pengiriman",
    area: input.area.trim(),
    joinDate: nowIso.slice(0, 10),
    status: "Aktif",
    statusAktif: true,
    vehicle,
    vehiclePlate,
    address: input.address?.trim() || null,
    birthDate: input.birthDate || null,
    emergencyContact: input.emergencyContact ?? null,
    avatarUrl: "/logo-icon.png",
    tarifPerJam: Math.round(dailyRate / 8),
    dailyRate,
    createdAt: nowIso,
    updatedAt: nowIso,
    mustChangePassword: false,
    deactivatedAt: null,
    idKaryawan: employeeId,
  };

  const { passwordHash, salt } = hashPasswordScrypt(input.password);
  const credential: CredentialRecord = {
    userId: id,
    passwordHash,
    salt,
    algoritma: "scrypt",
    diubahPada: nowIso,
  };

  const defaultSettings: CourierWorkSettings = {
    courierId: id,
    workDays: [1, 2, 3, 4, 5, 6],
    defaultStartTime: DEFAULT_SHIFT_RULES.startTime,
    defaultEndTime: DEFAULT_SHIFT_RULES.endTime,
    lateToleranceMinutes: DEFAULT_SHIFT_RULES.lateToleranceMinutes,
    workLocation: null,
    checkpoints: [],
    updatedBy: "self-register",
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    id,
    "courier_create",
    {
      selfRegistered: true,
      employeeId,
      email: normalizedEmail,
      area: newUser.area,
    },
    nowIso,
  );

  const indexEntries = buildUserIndexEntries(newUser);
  const updates: Record<string, unknown> = {
    [`users/${id}`]: newUser,
    [`credentials/${id}`]: credential,
    [`courierSettings/${id}`]: defaultSettings,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  };
  for (const [k, v] of Object.entries(indexEntries)) {
    updates[`userIndex/${k}`] = v;
  }
  const finalUsernameKey = normalizeLoginKey(username);
  if (finalUsernameKey) {
    updates[`userIndex/${finalUsernameKey}`] = {
      userId: id,
      updatedAt: nowIso,
    } satisfies UserIndexEntry;
  }

  await rtdbMultiUpdate(updates);

  const loginResult = await loginWithCredentials(
    normalizedEmail,
    input.password,
    { userAgent: meta?.userAgent || "self-register" },
  );
  if (!loginResult) {
    return {
      error: "Akun berhasil dibuat, silakan masuk secara manual.",
      status: 500,
    };
  }
  return loginResult;
}

/**
 * Meminta token reset kata sandi (berlaku 30 menit, tersimpan sebagai hash SHA-256).
 * Selalu mengembalikan pesan netral agar tidak membocorkan eksistensi akun.
 */
export async function requestPasswordReset(identifier: string): Promise<{
  message: string;
  deliveryMode?: "email" | "local_dev" | "owner_assisted";
  resetToken?: string;
  expiresAt?: string;
}> {
  await ensureRtdbSeeded();
  const isProduction = process.env.NODE_ENV === "production";
  const emailConfigured = isEmailDeliveryConfigured();
  const neutralMessage =
    isProduction && !emailConfigured
      ? "Layanan email reset sandi otomatis belum dikonfigurasi. Silakan hubungi Owner untuk mereset kata sandi akun Anda."
      : "Jika identitas terdaftar dan aktif, kode reset kata sandi (berlaku 30 menit) telah disiapkan.";

  if (isProduction && !emailConfigured) {
    return {
      message: neutralMessage,
      deliveryMode: "owner_assisted",
    };
  }

  const loginKey = normalizeLoginKey(identifier);
  if (!loginKey) {
    return { message: neutralMessage };
  }

  const indexed = await rtdbGet<UserIndexEntry | string>(
    `userIndex/${loginKey}`,
  );
  const userId =
    typeof indexed === "string"
      ? indexed
      : indexed && typeof indexed === "object"
        ? indexed.userId
        : null;

  if (!userId) {
    return { message: neutralMessage };
  }

  const rawUser = await rtdbGet<Record<string, unknown>>(`users/${userId}`);
  if (!rawUser || typeof rawUser !== "object") {
    return { message: neutralMessage };
  }

  const user = normalizeUser(rawUser, userId);
  if (!user.statusAktif) {
    return { message: neutralMessage };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS).toISOString();
  const rawToken = `rst_${crypto.randomBytes(12).toString("hex")}`;
  const tokenHash = hashSessionToken(rawToken);
  const resetId = `pr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;

  const record: PasswordResetTokenRecord = {
    id: resetId,
    userId: user.id,
    tokenHash,
    expiresAt,
    usedAt: null,
    createdAt: nowIso,
  };

  let emailSent = false;
  let emailProvider: "resend" | "webhook" | "none" = "none";
  if (emailConfigured && user.email) {
    const delivery = await sendPasswordResetEmail({
      to: user.email,
      recipientName: user.name,
      resetToken: rawToken,
      expiresAt,
    });
    emailSent = delivery.sent;
    emailProvider = delivery.provider;
  }

  const auditEntry = createAuditLogEntry(
    user.id,
    "password_reset_request",
    { resetId, expiresAt, emailSent, emailProvider },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`passwordResets/${resetId}`]: record,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  // Dalam mode pengembangan/lokal (non-production), sertakan token agar alur dapat diuji langsung tanpa SMTP
  const exposeLocalToken = !isProduction;
  return {
    message: neutralMessage,
    deliveryMode: emailSent
      ? "email"
      : exposeLocalToken
        ? "local_dev"
        : "owner_assisted",
    ...(exposeLocalToken ? { resetToken: rawToken, expiresAt } : {}),
  };
}

/**
 * Menyelesaikan reset kata sandi menggunakan token sekali pakai (berlaku 30 menit).
 * Memperbarui `credentials/{userId}` (scrypt) dan mencabut seluruh sesi aktif pengguna.
 */
export async function completePasswordReset(
  rawToken: string,
  newPassword: string,
): Promise<
  { ok: true; revokedSessions: number } | { error: string; status: number }
> {
  await ensureRtdbSeeded();

  const tokenHash = hashSessionToken(rawToken.trim());
  const matchedResets = await rtdbQueryByChildEqual<PasswordResetTokenRecord>(
    "passwordResets",
    "tokenHash",
    tokenHash,
  );

  let matched: PasswordResetTokenRecord | null = null;
  for (const [id, rec] of Object.entries(matchedResets || {})) {
    if (!rec || typeof rec !== "object") continue;
    if (rec.tokenHash === tokenHash) {
      matched = { ...rec, id: rec.id || id };
      break;
    }
  }

  if (!matched) {
    return {
      error: "Token reset tidak valid atau tidak ditemukan.",
      status: 400,
    };
  }
  if (matched.usedAt) {
    return {
      error: "Token reset ini sudah pernah digunakan.",
      status: 400,
    };
  }
  if (new Date(matched.expiresAt).getTime() <= Date.now()) {
    return {
      error: "Token reset sudah kedaluwarsa. Silakan minta kode reset baru.",
      status: 400,
    };
  }

  const [rawUser, rawSessions] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${matched.userId}`),
    rtdbQueryByChildEqual<SessionRecord>("sessions", "userId", matched.userId),
  ]);
  if (!rawUser || typeof rawUser !== "object") {
    return { error: "Akun pengguna tidak ditemukan.", status: 404 };
  }
  const user = normalizeUser(rawUser, matched.userId);
  if (!user.statusAktif) {
    return {
      error: "Akun Anda berstatus nonaktif. Hubungi Owner.",
      status: 403,
    };
  }

  const nowIso = new Date().toISOString();
  const { passwordHash, salt } = hashPasswordScrypt(newPassword);
  const credential: CredentialRecord = {
    userId: user.id,
    passwordHash,
    salt,
    algoritma: "scrypt",
    diubahPada: nowIso,
  };

  const updatedUser: KurirUser = {
    ...user,
    mustChangePassword: false,
    updatedAt: nowIso,
  };

  const updates: Record<string, unknown> = {
    [`users/${user.id}`]: updatedUser,
    [`credentials/${user.id}`]: credential,
    [`passwordResets/${matched.id}`]: {
      ...matched,
      usedAt: nowIso,
    } satisfies PasswordResetTokenRecord,
  };

  let revokedSessions = 0;
  for (const [sid, sess] of Object.entries(rawSessions || {})) {
    if (sess && sess.userId === user.id) {
      updates[`sessions/${sid}`] = null;
      revokedSessions += 1;
    }
  }

  const auditEntry = createAuditLogEntry(
    user.id,
    "password_reset_complete",
    { resetId: matched.id, revokedSessions },
    nowIso,
  );
  updates[`auditLog/${auditEntry.id}`] = auditEntry;

  await rtdbMultiUpdate(updates);
  return { ok: true, revokedSessions };
}

export interface ProfileCompletenessReport {
  percentage: number;
  isComplete: boolean;
  completedFields: string[];
  missingFields: string[];
}

export function getProfileCompletenessReport(
  user: SafeKurirUser,
): ProfileCompletenessReport {
  const items: Array<{ key: string; ok: boolean }> = [
    { key: "name", ok: Boolean(user.name && user.name.trim().length >= 2) },
    { key: "email", ok: Boolean(user.email && user.email.includes("@")) },
    { key: "phone", ok: Boolean(user.phone && user.phone.trim().length >= 8) },
    { key: "area", ok: Boolean(user.area && user.area.trim().length >= 2) },
    {
      key: "vehicle",
      ok: Boolean(user.vehicle && user.vehicle.trim().length >= 2),
    },
    {
      key: "avatarUrl",
      ok: Boolean(user.avatarUrl && user.avatarUrl !== "/logo-icon.png"),
    },
    {
      key: "address",
      ok: Boolean(user.address && user.address.trim().length >= 5),
    },
    {
      key: "emergencyContact",
      ok: Boolean(user.emergencyContact?.name && user.emergencyContact?.phone),
    },
  ];
  const completedFields = items.filter((i) => i.ok).map((i) => i.key);
  const missingFields = items.filter((i) => !i.ok).map((i) => i.key);
  const percentage = Math.round((completedFields.length / items.length) * 100);
  return {
    percentage,
    isComplete: missingFields.length === 0,
    completedFields,
    missingFields,
  };
}

/**
 * Mengambil profil sendiri beserta persentase kelengkapan profil.
 */
export async function getOwnProfile(actor: SafeKurirUser): Promise<{
  user: SafeKurirUser;
  completenessPct: number;
  profileCompleteness: ProfileCompletenessReport;
}> {
  await ensureRtdbSeeded();
  const rawUser = await rtdbGet<Record<string, unknown>>(`users/${actor.id}`);
  const freshUser = sanitizeUserForActor(
    rawUser ? normalizeUser(rawUser, actor.id) : actor,
  );
  const profileCompleteness = getProfileCompletenessReport(freshUser);
  return {
    user: freshUser,
    completenessPct: profileCompleteness.percentage,
    profileCompleteness,
  };
}

/**
 * Memperbarui data profil pribadi milik pengguna yang sedang login.
 * Memperbarui `userIndex` secara atomik jika nomor HP atau username berubah.
 */
export async function updateOwnProfile(
  actor: SafeKurirUser,
  input: UpdateProfileInput,
): Promise<
  | { user: SafeKurirUser; completenessPct: number }
  | { error: string; status: number }
> {
  await ensureRtdbSeeded();

  const [rawUser, rawUserIndex] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${actor.id}`),
    rtdbGet<Record<string, UserIndexEntry | string>>("userIndex"),
  ]);

  if (!rawUser || typeof rawUser !== "object") {
    return { error: "Profil pengguna tidak ditemukan.", status: 404 };
  }

  const existing = normalizeUser(rawUser, actor.id);
  const nowIso = new Date().toISOString();

  const nextEmail = input.email?.trim().toLowerCase() || existing.email;
  const oldEmailKey = normalizeLoginKey(existing.email);
  const newEmailKey = normalizeLoginKey(nextEmail);
  if (newEmailKey && newEmailKey !== oldEmailKey) {
    const conflict = rawUserIndex?.[newEmailKey];
    const conflictUid =
      typeof conflict === "string" ? conflict : conflict?.userId;
    if (conflictUid && conflictUid !== actor.id) {
      return {
        error: "Email sudah digunakan oleh akun lain.",
        status: 409,
      };
    }
  }

  const nextPhone = input.phone?.trim() || existing.phone;
  const oldPhoneKey = normalizeLoginKey(existing.phone);
  const newPhoneKey = normalizeLoginKey(nextPhone);
  if (newPhoneKey && newPhoneKey !== oldPhoneKey) {
    const conflict = rawUserIndex?.[newPhoneKey];
    const conflictUid =
      typeof conflict === "string" ? conflict : conflict?.userId;
    if (conflictUid && conflictUid !== actor.id) {
      return {
        error: "Nomor HP sudah digunakan oleh akun lain.",
        status: 409,
      };
    }
  }

  const nextUsername =
    input.username !== undefined
      ? input.username?.trim().toLowerCase() || null
      : (existing.username ?? null);
  const oldUsernameKey = existing.username
    ? normalizeLoginKey(existing.username)
    : "";
  const newUsernameKey = nextUsername ? normalizeLoginKey(nextUsername) : "";
  if (newUsernameKey && newUsernameKey !== oldUsernameKey) {
    const conflict = rawUserIndex?.[newUsernameKey];
    const conflictUid =
      typeof conflict === "string" ? conflict : conflict?.userId;
    if (conflictUid && conflictUid !== actor.id) {
      return {
        error: "Username sudah digunakan oleh akun lain.",
        status: 409,
      };
    }
  }

  const nextVehicle =
    input.vehicle !== undefined ? input.vehicle.trim() : existing.vehicle;
  const nextVehiclePlate =
    nextVehicle && nextVehicle !== "-"
      ? input.vehiclePlate !== undefined
        ? input.vehiclePlate?.trim().toUpperCase() || null
        : (existing.vehiclePlate ?? null)
      : null;

  if (
    (input.vehicle !== undefined || input.vehiclePlate !== undefined) &&
    nextVehicle &&
    nextVehicle !== "-" &&
    !nextVehiclePlate
  ) {
    return {
      error: "Nomor kendaraan wajib diisi jika kendaraan dipilih.",
      status: 400,
    };
  }

  const updatedUser: KurirUser = {
    ...existing,
    name: input.name?.trim() || existing.name,
    nama: input.name?.trim() || existing.name,
    username: nextUsername,
    email: nextEmail,
    phone: nextPhone,
    noHp: nextPhone,
    vehicle: nextVehicle,
    vehiclePlate: nextVehiclePlate,
    address:
      input.address !== undefined ? input.address : (existing.address ?? null),
    birthDate:
      input.birthDate !== undefined
        ? input.birthDate
        : (existing.birthDate ?? null),
    emergencyContact:
      input.emergencyContact !== undefined
        ? input.emergencyContact
        : (existing.emergencyContact ?? null),
    avatarUrl:
      input.avatarUrl !== undefined
        ? input.avatarUrl || existing.avatarUrl
        : existing.avatarUrl,
    updatedAt: nowIso,
  };

  const completenessPct = computeProfileCompletenessPct(updatedUser);
  if (completenessPct >= 100 && !updatedUser.profileCompletedAt) {
    updatedUser.profileCompletedAt = nowIso;
  }

  const auditEntry = createAuditLogEntry(
    actor.id,
    "profile_update",
    {
      completenessPct,
      updatedFields: Object.keys(input),
    },
    nowIso,
  );

  const updates: Record<string, unknown> = {
    [`users/${actor.id}`]: updatedUser,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  };

  if (newEmailKey !== oldEmailKey) {
    if (oldEmailKey) updates[`userIndex/${oldEmailKey}`] = null;
    if (newEmailKey) {
      updates[`userIndex/${newEmailKey}`] = {
        userId: actor.id,
        keyType: "email",
        updatedAt: nowIso,
      } satisfies UserIndexEntry;
    }
  }

  if (newPhoneKey !== oldPhoneKey) {
    if (oldPhoneKey) updates[`userIndex/${oldPhoneKey}`] = null;
    if (newPhoneKey) {
      updates[`userIndex/${newPhoneKey}`] = {
        userId: actor.id,
        keyType: "phone",
        updatedAt: nowIso,
      } satisfies UserIndexEntry;
    }
  }

  if (newUsernameKey !== oldUsernameKey) {
    if (oldUsernameKey) updates[`userIndex/${oldUsernameKey}`] = null;
    if (newUsernameKey) {
      updates[`userIndex/${newUsernameKey}`] = {
        userId: actor.id,
        updatedAt: nowIso,
      } satisfies UserIndexEntry;
    }
  }

  await rtdbMultiUpdate(updates);

  return { user: sanitizeUserForActor(updatedUser), completenessPct };
}

/**
 * Mengganti kata sandi sendiri dengan verifikasi sandi lama (scrypt),
 * mencabut sesi perangkat lain (tetap mempertahankan `currentSessionId`), dan mencatat auditLog.
 */
export async function changeOwnPassword(
  actor: SafeKurirUser,
  input: ChangePasswordInput,
  currentSessionId?: string,
): Promise<
  { ok: true; revokedOtherSessions: number } | { error: string; status: number }
> {
  await ensureRtdbSeeded();

  const [rawUser, credential, rawSessions] = await Promise.all([
    rtdbGet<Record<string, unknown>>(`users/${actor.id}`),
    rtdbGet<CredentialRecord>(`credentials/${actor.id}`),
    rtdbQueryByChildEqual<SessionRecord>("sessions", "userId", actor.id),
  ]);

  if (!rawUser || !credential) {
    return { error: "Kredensial akun tidak ditemukan.", status: 404 };
  }

  const validOld = verifyPasswordScrypt(input.currentPassword, credential);
  if (!validOld) {
    return {
      error: "Kata sandi saat ini tidak sesuai.",
      status: 401,
    };
  }

  const existing = normalizeUser(rawUser, actor.id);
  const nowIso = new Date().toISOString();
  const { passwordHash, salt } = hashPasswordScrypt(input.newPassword);

  const nextCredential: CredentialRecord = {
    userId: actor.id,
    passwordHash,
    salt,
    algoritma: "scrypt",
    diubahPada: nowIso,
  };

  const updatedUser: KurirUser = {
    ...existing,
    mustChangePassword: false,
    updatedAt: nowIso,
  };

  const updates: Record<string, unknown> = {
    [`users/${actor.id}`]: updatedUser,
    [`credentials/${actor.id}`]: nextCredential,
  };

  let revokedOtherSessions = 0;
  for (const [sid, sess] of Object.entries(rawSessions || {})) {
    if (sess && sess.userId === actor.id && sid !== currentSessionId) {
      updates[`sessions/${sid}`] = null;
      revokedOtherSessions += 1;
    }
  }

  const auditEntry = createAuditLogEntry(
    actor.id,
    "password_change",
    { revokedOtherSessions },
    nowIso,
  );
  updates[`auditLog/${auditEntry.id}`] = auditEntry;

  await rtdbMultiUpdate(updates);
  return { ok: true, revokedOtherSessions };
}
