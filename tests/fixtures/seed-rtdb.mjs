import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

function normalizeLoginKey(raw) {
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

function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString("hex");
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

function buildUserIndexEntries(user, updatedAt) {
  const entries = {};
  const keys = [
    { raw: user.email, keyType: "email" },
    { raw: user.phone, keyType: "phone" },
    { raw: user.employeeId, keyType: "employeeId" },
    ...(user.username ? [{ raw: user.username }] : []),
  ];
  for (const item of keys) {
    if (!item.raw) continue;
    const key = normalizeLoginKey(item.raw);
    if (key) {
      entries[key] = {
        userId: user.id,
        ...(item.keyType ? { keyType: item.keyType } : {}),
        updatedAt,
      };
    }
  }
  return entries;
}

/**
 * Fixture khusus pengujian terisolasi (`tests/` & `scripts/test.mjs`).
 * TIDAK pernah diimpor oleh kode aplikasi produksi (`src/`).
 */
export function buildTestRtdbData(password = "password123") {
  const now = new Date();
  const nowIso = now.toISOString();
  const todayYmd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const ownerUser = {
    id: "usr-owner-1",
    employeeId: "OWN-0001",
    name: "Owner Operasional",
    username: "owner",
    email: "owner@kurirtrack.id",
    phone: "081100000001",
    role: "administrator",
    position: "Administrator & Fleet Operations",
    area: "Kantor Pusat",
    joinDate: todayYmd,
    status: "Aktif",
    vehicle: "",
    avatarUrl: "/logo-icon.png",
    tarifPerJam: 0,
    dailyRate: 0,
    statusAktif: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    nama: "Owner Operasional",
    noHp: "081100000001",
    idKaryawan: "OWN-0001",
    peran: "administrator",
  };

  const delvaUser = {
    id: "usr-delvagestio",
    employeeId: "KTR-0001",
    name: "Delva Gestio",
    username: "delvagestio",
    email: "delvagestio@kurirtrack.id",
    phone: "081200000001",
    role: "kurir",
    position: "Kurir Operasional",
    area: "Area Operasional",
    joinDate: todayYmd,
    status: "Aktif",
    vehicle: "Motor Kecil",
    vehiclePlate: "B 1234 KTR",
    avatarUrl: "/logo-icon.png",
    tarifPerJam: 18750,
    dailyRate: 150000,
    statusAktif: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    nama: "Delva Gestio",
    noHp: "081200000001",
    idKaryawan: "KTR-0001",
    peran: "kurir",
  };

  const users = {};
  const userIndex = {};
  const credentials = {};

  for (const u of [ownerUser, delvaUser]) {
    users[u.id] = u;
    Object.assign(userIndex, buildUserIndexEntries(u, nowIso));
    const hashed = hashPasswordScrypt(password);
    credentials[u.id] = {
      userId: u.id,
      passwordHash: hashed.passwordHash,
      salt: hashed.salt,
      algoritma: hashed.algoritma,
      diubahPada: nowIso,
    };
  }

  return {
    users,
    userIndex,
    credentials,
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

export function seedTestRtdbFile(filePath, password = "password123") {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const data = buildTestRtdbData(password);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  return data;
}

export async function seedTestRtdb(rtdbModule, password = "password123") {
  const data = buildTestRtdbData(password);
  await rtdbModule.rtdbMultiUpdate({
    users: data.users,
    userIndex: data.userIndex,
    credentials: data.credentials,
  });
  return data;
}
