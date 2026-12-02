import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { root } from "../scripts/lib.mjs";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-rtdb-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const permissions = await import("../src/lib/permissions.ts");
const authService = await import("../src/services/auth.service.ts");
const courierService = await import(
  "../src/services/courier-settings.service.ts"
);
const kurirService = await import("../src/services/kurir.service.ts");
const rateLimit = await import("../src/lib/rate-limit.ts");
const validators = await import("../src/validators/kurir.ts");

let createdCourier = null;

const SAMPLE_SVG_PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("scrypt password hashing uses random salt and constant-time verification", () => {
  const first = rtdb.hashPasswordScrypt("SandiKuat#2026");
  const second = rtdb.hashPasswordScrypt("SandiKuat#2026");

  assert.equal(first.algoritma, "scrypt");
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.passwordHash, second.passwordHash);
  assert.equal(first.passwordHash.length, 128);

  assert.equal(rtdb.verifyPasswordScrypt("SandiKuat#2026", first), true);
  assert.equal(rtdb.verifyPasswordScrypt("SandiSalah", first), false);
  assert.equal(
    rtdb.verifyPasswordScrypt("SandiKuat#2026", {
      ...first,
      algoritma: "plaintext",
    }),
    false,
  );
  assert.equal(
    rtdb.verifyPasswordScrypt("SandiKuat#2026", {
      ...first,
      passwordHash: "00".repeat(64),
    }),
    false,
  );
});

test("normalizeLoginKey normalizes email, phone, employeeId and sanitizes illegal RTDB key chars", () => {
  const emailKey = rtdb.normalizeLoginKey("  Owner@KurirTrack.ID ");
  assert.equal(emailKey, "owner@kurirtrack~2eid");
  assert.doesNotMatch(emailKey, /[.#$[\]/]/);

  const phoneKey = rtdb.normalizeLoginKey("0812-3456 7890");
  assert.equal(phoneKey, "081234567890");

  const empKey = rtdb.normalizeLoginKey(" KTR-2048 ");
  assert.equal(empKey, "ktr2048");

  const hostileKey = rtdb.normalizeLoginKey("a.b#c$d[e]f/g~h");
  assert.doesNotMatch(hostileKey, /[.#$[\]/]/);
  assert.ok(hostileKey.includes("~7e"));
});

test("parseServiceAccountCredential supports raw JSON, base64 JSON, and split Vercel env vars", () => {
  const sample = {
    project_id: "kurirtracker",
    client_email: "firebase-adminsdk@kurirtracker.iam.gserviceaccount.com",
    private_key: "-----BEGIN PRIVATE KEY-----\\nLINE2\\n-----END PRIVATE KEY-----\\n",
  };

  const fromRaw = rtdb.parseServiceAccountCredential({
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(sample),
  });
  assert.equal(fromRaw?.projectId, "kurirtracker");
  assert.equal(fromRaw?.clientEmail, sample.client_email);
  assert.ok(fromRaw?.privateKey?.includes("\nLINE2\n"));

  const fromBase64 = rtdb.parseServiceAccountCredential({
    FIREBASE_SERVICE_ACCOUNT_JSON: Buffer.from(
      JSON.stringify(sample),
      "utf8",
    ).toString("base64"),
  });
  assert.equal(fromBase64?.projectId, "kurirtracker");
  assert.ok(fromBase64?.privateKey?.includes("\nLINE2\n"));

  const fromSplit = rtdb.parseServiceAccountCredential({
    FIREBASE_PROJECT_ID: "kurirtracker",
    FIREBASE_CLIENT_EMAIL: sample.client_email,
    FIREBASE_PRIVATE_KEY: sample.private_key,
  });
  assert.equal(fromSplit?.projectId, "kurirtracker");
  assert.equal(fromSplit?.clientEmail, sample.client_email);
  assert.ok(fromSplit?.privateKey?.includes("\nLINE2\n"));

  assert.equal(rtdb.parseServiceAccountCredential({}), null);
});

test("seeded local RTDB bootstraps owner and delvagestio only without dummy operational data and populates scrypt credentials + userIndex", async () => {
  await rtdb.ensureRtdbSeeded();
  assert.equal(rtdb.getStorageMode(), "local-rtdb-json");

  const users = await rtdb.rtdbGet("users");
  const credentials = await rtdb.rtdbGet("credentials");
  const userIndex = await rtdb.rtdbGet("userIndex");
  const attendance = await rtdb.rtdbGet("attendance");
  const activeShifts = await rtdb.rtdbGet("activeShifts");
  const dailySummary = await rtdb.rtdbGet("dailySummary");
  const courierSettings = await rtdb.rtdbGet("courierSettings");
  const shiftProfiles = await rtdb.rtdbGet("shiftProfiles");

  // Bootstrap hanya 2 akun inti (owner + delvagestio), nol data dummy absensi/jadwal/shift
  assert.equal(Object.keys(users || {}).length, 2);
  assert.ok(users["usr-owner-1"]);
  assert.ok(users["usr-delvagestio"]);
  assert.equal(Object.keys(attendance || {}).length, 0);
  assert.equal(Object.keys(activeShifts || {}).length, 0);
  assert.equal(Object.keys(dailySummary || {}).length, 0);
  assert.equal(Object.keys(courierSettings || {}).length, 0);
  assert.equal(Object.keys(shiftProfiles || {}).length, 0);

  for (const [uid, user] of Object.entries(users)) {
    assert.equal(
      "password" in user,
      false,
      `Plaintext password leaked in users/${uid}`,
    );
    assert.ok(credentials[uid], `Missing credentials/${uid}`);
    assert.equal(credentials[uid].algoritma, "scrypt");
    assert.ok(credentials[uid].salt.length >= 16);
    assert.equal(credentials[uid].passwordHash.length, 128);
  }

  assert.equal(
    userIndex[rtdb.normalizeLoginKey("owner@kurirtrack.id")]?.userId,
    "usr-owner-1",
  );
  assert.equal(
    userIndex[rtdb.normalizeLoginKey("delvagestio")]?.userId,
    "usr-delvagestio",
  );

  // Create real courier via courierService for subsequent tests
  const ownerLogin = await authService.loginWithCredentials(
    "owner@kurirtrack.id",
    "password123",
  );
  assert.ok(ownerLogin);
  const res = await courierService.createManagedCourier(ownerLogin.user, {
    name: "Budi Unit",
    email: "budi.unit@kurirtrack.id",
    phone: "081234567890",
    area: "Jakarta Selatan (Hub Ampera)",
    vehicle: "Motor - B 4821 SXT",
    dailyRate: 150000,
    temporaryPassword: "password123",
    workLocation: {
      name: "Hub Ampera",
      lat: -6.26152,
      lng: 106.81064,
      radiusMeters: 200,
    },
    checkpoints: [
      {
        name: "Hub Ampera",
        lat: -6.26152,
        lng: 106.81064,
        radiusMeters: 200,
        purpose: "both",
        active: true,
      },
    ],
  });
  assert.equal("courier" in res, true);
  createdCourier = res.courier;
  await authService.logoutSession(ownerLogin.token);

  const updatedUserIndex = await rtdb.rtdbGet("userIndex");
  assert.equal(
    updatedUserIndex[rtdb.normalizeLoginKey("0812-3456-7890")]?.userId,
    createdCourier.id,
  );
  assert.equal(
    updatedUserIndex[rtdb.normalizeLoginKey(createdCourier.employeeId)]?.userId,
    createdCourier.id,
  );
});

test("login supports email and username only (rejects phone and employeeId); sessions store tokenHash, expire cleanly, and revoke on logout", async () => {
  const invalid = await authService.loginWithCredentials(
    "owner@kurirtrack.id",
    "wrong-password",
  );
  assert.equal(invalid, null);

  const byEmail = await authService.loginWithCredentials(
    "OWNER@kurirtrack.id",
    "password123",
    { userAgent: "unit-test-owner" },
  );
  assert.ok(byEmail);
  assert.equal(byEmail.user.role, "administrator");

  const storedSession = await rtdb.rtdbGet(`sessions/${byEmail.sessionId}`);
  assert.ok(storedSession);
  assert.equal(storedSession.userId, "usr-owner-1");
  assert.equal(storedSession.peran, "administrator");
  assert.notEqual(storedSession.tokenHash, byEmail.token);
  assert.equal(
    storedSession.tokenHash,
    authService.hashSessionToken(byEmail.token),
  );
  assert.equal(storedSession.userAgent, "unit-test-owner");

  const verified = await authService.verifySessionToken(byEmail.token);
  assert.ok(verified);
  assert.equal(verified.user.id, "usr-owner-1");
  assert.equal(verified.session.sessionId, byEmail.sessionId);

  const byUsername = await authService.loginWithCredentials(
    "delvagestio",
    "password123",
  );
  assert.ok(byUsername);
  assert.equal(byUsername.user.id, "usr-delvagestio");

  const byPhone = await authService.loginWithCredentials(
    "0812-3456-7890",
    "password123",
  );
  assert.equal(byPhone, null);

  const byEmpId = await authService.loginWithCredentials(
    createdCourier.employeeId.toLowerCase(),
    "password123",
  );
  assert.equal(byEmpId, null);

  // Short-lived session expires and gets auto-deleted from RTDB
  const shortLived = await authService.loginWithCredentials(
    createdCourier.email,
    "password123",
    { ttlMs: 10 },
  );
  assert.ok(shortLived);
  await new Promise((r) => setTimeout(r, 30));
  const afterExpiry = await authService.verifySessionToken(shortLived.token);
  assert.equal(afterExpiry, null);
  const deletedExpired = await rtdb.rtdbGet(`sessions/${shortLived.sessionId}`);
  assert.equal(deletedExpired, null);

  // Explicit logout removes session and logs audit entry
  const logoutRes = await authService.logoutSession(byEmail.token);
  assert.equal(logoutRes.ok, true);
  assert.equal(logoutRes.revoked, true);
  assert.equal(await rtdb.rtdbGet(`sessions/${byEmail.sessionId}`), null);
  assert.equal(await authService.verifySessionToken(byEmail.token), null);

  const auditLog = await rtdb.rtdbGet("auditLog");
  const actions = Object.values(auditLog || {}).map((e) => e.aksi);
  assert.ok(actions.includes("login"));
  assert.ok(actions.includes("logout"));
});

test("RBAC permissions matrix enforces kurir vs owner boundaries", () => {
  assert.equal(permissions.isOwnerRole("administrator"), true);
  assert.equal(permissions.isOwnerRole("kurir"), false);

  assert.equal(
    permissions.hasPermission("kurir", "attendance", "clock-in"),
    true,
  );
  assert.equal(
    permissions.hasPermission("kurir", "attendance", "clock-out"),
    true,
  );
  assert.equal(
    permissions.hasPermission("kurir", "attendance", "read-own"),
    true,
  );
  assert.equal(permissions.hasPermission("kurir", "slaConfig", "read"), true);

  assert.equal(
    permissions.hasPermission("kurir", "attendance", "read-any"),
    false,
  );
  assert.equal(
    permissions.hasPermission("kurir", "couriers", "read-any"),
    false,
  );
  assert.equal(
    permissions.hasPermission("kurir", "slaConfig", "update"),
    false,
  );
  assert.equal(
    permissions.hasPermission("kurir", "reports", "export-csv"),
    false,
  );
  assert.equal(
    permissions.hasPermission("kurir", "auditLog", "read-any"),
    false,
  );

  assert.equal(
    permissions.hasPermissions("administrator", {
      couriers: ["read-any"],
      slaConfig: ["read", "update"],
      reports: ["read-any", "export-csv"],
      auditLog: ["read-any"],
    }),
    true,
  );
  assert.equal(
    permissions.hasPermission("unknown", "attendance", "read-own"),
    false,
  );
});

test("atomic multi-path clock-in & clock-out update attendance, activeShifts, dailySummary, and auditLog", async () => {
  const loginRes = await authService.loginWithCredentials(
    createdCourier.email,
    "password123",
  );
  assert.ok(loginRes);
  const kurir = loginRes.user;

  // Clock-out before clock-in fails with 400
  const prematureOut = await kurirService.performClockOut(kurir, {
    photoDataUrl: SAMPLE_SVG_PHOTO,
    lat: -6.2615,
    lng: 106.8106,
    accuracy: 10,
    addressLabel: "Hub Ampera",
  });
  assert.equal("error" in prematureOut, true);
  assert.equal(prematureOut.status, 400);

  // Clock-in writes all 4 RTDB nodes atomically
  const clockInRes = await kurirService.performClockIn(kurir, {
    photoDataUrl: SAMPLE_SVG_PHOTO,
    lat: -6.26152,
    lng: 106.81064,
    accuracy: 8,
    addressLabel: "Hub Ampera Test",
  });
  assert.equal("record" in clockInRes, true);
  const rec = clockInRes.record;
  assert.equal(rec.userId, kurir.id);
  assert.equal(rec.courierName, kurir.name);
  assert.equal(rec.employeeId, kurir.employeeId);
  assert.equal(rec.dailyRate, 150000);
  assert.equal(rec.koordinat.lat, -6.26152);
  assert.equal(rec.koordinat.lng, 106.81064);

  const storedAtt = await rtdb.rtdbGet(`attendance/${rec.id}`);
  assert.ok(storedAtt);
  assert.equal(storedAtt.tipe, "clock_in");

  const storedShiftIn = await rtdb.rtdbGet(
    `activeShifts/${rec.date}/${kurir.id}`,
  );
  assert.ok(storedShiftIn);
  assert.equal(storedShiftIn.status, "working");
  assert.equal(storedShiftIn.attendanceMasukId, rec.id);

  const storedSummaryIn = await rtdb.rtdbGet(
    `dailySummary/${rec.date}/${kurir.id}`,
  );
  assert.ok(storedSummaryIn);
  assert.ok(storedSummaryIn.jumlahShift >= 1);
  assert.ok(storedSummaryIn.biayaEstimasi >= 150000);

  // Duplicate clock-in returns 409
  const duplicateIn = await kurirService.performClockIn(kurir, {
    photoDataUrl: SAMPLE_SVG_PHOTO,
    lat: -6.26152,
    lng: 106.81064,
  });
  assert.equal("error" in duplicateIn, true);
  assert.equal(duplicateIn.status, 409);

  // Clock-out updates attendance, activeShifts, dailySummary, auditLog atomically
  const clockOutRes = await kurirService.performClockOut(kurir, {
    photoDataUrl: SAMPLE_SVG_PHOTO,
    lat: -6.26155,
    lng: 106.81068,
    accuracy: 9,
    addressLabel: "Hub Ampera Test",
  });
  assert.equal("record" in clockOutRes, true);
  assert.ok(clockOutRes.record.clockOutAt);
  assert.equal(clockOutRes.record.tipe, "clock_out");
  assert.equal(clockOutRes.record.clockOutAddress, "Hub Ampera Test");

  const storedShiftOut = await rtdb.rtdbGet(
    `activeShifts/${rec.date}/${kurir.id}`,
  );
  assert.equal(storedShiftOut.status, "completed");
  assert.equal(storedShiftOut.attendanceKeluarId, rec.id);

  const auditEntries = Object.values((await rtdb.rtdbGet("auditLog")) || {});
  assert.ok(
    auditEntries.some(
      (e) => e.aksi === "clock_in" && e.detail?.attendanceId === rec.id,
    ),
  );
  assert.ok(
    auditEntries.some(
      (e) => e.aksi === "clock_out" && e.detail?.attendanceId === rec.id,
    ),
  );
});

test("SLA calculation, owner-only slaConfig updates, attendance scoping, and CSV export", async () => {
  const slaCfg = rtdb.DEFAULT_SLA_CONFIG;
  const onTime = rtdb.computeSlaFromClockIn(
    "2026-12-01T08:10:00+07:00",
    slaCfg,
  );
  assert.equal(onTime.slaStatus, "on_time");
  assert.equal(onTime.lateMinutes, 0);

  const late = rtdb.computeSlaFromClockIn("2026-12-01T08:30:00+07:00", slaCfg);
  assert.equal(late.slaStatus, "late");
  assert.equal(late.lateMinutes, 15);

  const kurirLogin = await authService.loginWithCredentials(
    createdCourier.email,
    "password123",
  );
  const ownerLogin = await authService.loginWithCredentials(
    "owner@kurirtrack.id",
    "password123",
  );
  assert.ok(kurirLogin && ownerLogin);

  // Courier cannot view other couriers' attendance even if requesting courierId
  const kurirAtt = await kurirService.listAttendanceRecords(kurirLogin.user, {
    courierId: "usr-other-courier",
  });
  assert.ok(kurirAtt.records.every((r) => r.userId === kurirLogin.user.id));

  // Courier cannot update slaConfig
  const kurirSlaAttempt = await kurirService.updateSlaConfig(kurirLogin.user, {
    lateToleranceMinutes: 30,
  });
  assert.equal("error" in kurirSlaAttempt, true);
  assert.equal(kurirSlaAttempt.status, 403);

  // Owner updates slaConfig with audit metadata
  const ownerSlaUpdate = await kurirService.updateSlaConfig(ownerLogin.user, {
    clockInDeadline: "08:30",
    lateToleranceMinutes: 20,
    dailyRate: 175000,
    onTimeIncentive: 30000,
  });
  assert.equal("slaConfig" in ownerSlaUpdate, true);
  assert.equal(ownerSlaUpdate.slaConfig.clockInDeadline, "08:30");
  assert.equal(ownerSlaUpdate.slaConfig.targetMasuk, "08:30");
  assert.equal(ownerSlaUpdate.slaConfig.toleransiMenit, 20);
  assert.equal(ownerSlaUpdate.slaConfig.dailyRate, 175000);
  assert.equal(ownerSlaUpdate.slaConfig.diperbaruiOleh, ownerLogin.user.id);
  assert.ok(ownerSlaUpdate.slaConfig.diperbaruiPada);

  // CSV export RBAC + UTF-8 BOM + formula-injection escaping
  const kurirCsvAttempt = await kurirService.exportAttendanceCsvForOwner(
    kurirLogin.user,
  );
  assert.equal("error" in kurirCsvAttempt, true);
  assert.equal(kurirCsvAttempt.status, 403);

  const ownerCsv = await kurirService.exportAttendanceCsvForOwner(
    ownerLogin.user,
  );
  assert.equal("csv" in ownerCsv, true);
  assert.ok(ownerCsv.csv.startsWith("\uFEFF"));
  assert.ok(ownerCsv.csv.includes("Tanggal,ID Kurir,Nama Kurir"));
  assert.equal(kurirService.csvEscape("=CMD()"), "'=CMD()");
  assert.equal(kurirService.csvEscape(-6.26152), "-6.26152");

  const auditEntries = Object.values((await rtdb.rtdbGet("auditLog")) || {});
  assert.ok(auditEntries.some((e) => e.aksi === "sla_config_update"));
  assert.ok(auditEntries.some((e) => e.aksi === "export_csv"));
});

test("Zod validators reject malformed inputs strictly", () => {
  assert.equal(
    validators.clockActionSchema.safeParse({
      photoDataUrl: "javascript:alert(1)",
      lat: -6.2,
      lng: 106.8,
    }).success,
    false,
  );
  assert.equal(
    validators.clockActionSchema.safeParse({
      photoDataUrl: SAMPLE_SVG_PHOTO,
      lat: 999,
      lng: 106.8,
    }).success,
    false,
  );
  assert.equal(
    validators.attendanceQuerySchema.safeParse({
      startDate: "2026-12-10",
      endDate: "2026-12-01",
    }).success,
    false,
  );
  assert.equal(validators.updateSlaConfigSchema.safeParse({}).success, false);
  assert.equal(
    validators.updateSlaConfigSchema.safeParse({ clockInDeadline: "25:99" })
      .success,
    false,
  );
});

test("database.rules.json locks sensitive nodes, enforces server-only writes, and defines PRD 6.2 indexes", () => {
  const rulesDoc = JSON.parse(
    readFileSync(resolve(root, "database.rules.json"), "utf8"),
  );
  const rules = rulesDoc.rules;
  assert.equal(rules[".read"], false);
  assert.equal(rules[".write"], false);

  for (const locked of ["credentials", "sessions", "userIndex", "rateLimits"]) {
    assert.equal(
      rules[locked][".read"],
      false,
      `${locked} must deny client read`,
    );
    assert.equal(
      rules[locked][".write"],
      false,
      `${locked} must deny client write`,
    );
  }

  for (const serverWriteNode of [
    "users",
    "attendance",
    "activeShifts",
    "dailySummary",
    "slaConfig",
    "auditLog",
  ]) {
    assert.equal(
      rules[serverWriteNode][".write"],
      false,
      `${serverWriteNode} must be server-only write`,
    );
  }

  assert.deepEqual(
    new Set(rules.attendance[".indexOn"]),
    new Set(["userId", "tanggal", "waktu", "date"]),
  );
  assert.deepEqual(
    new Set(rules.activeShifts.$tanggal[".indexOn"]),
    new Set(["userId", "status"]),
  );
  assert.deepEqual(
    new Set(rules.dailySummary.$tanggal[".indexOn"]),
    new Set(["userId"]),
  );
  assert.deepEqual(
    new Set(rules.sessions[".indexOn"]),
    new Set(["userId", "tokenHash"]),
  );
  assert.deepEqual(
    new Set(rules.auditLog[".indexOn"]),
    new Set(["userId", "waktu"]),
  );
});

test("clockActionSchema rejects image/svg+xml data URLs and accepts raster PNG/JPEG", () => {
  const svgRejected = validators.clockActionSchema.safeParse({
    photoDataUrl:
      "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==",
    lat: -6.2,
    lng: 106.8,
  });
  assert.equal(svgRejected.success, false);

  const pngAccepted = validators.clockActionSchema.safeParse({
    photoDataUrl: SAMPLE_SVG_PHOTO,
    lat: -6.2,
    lng: 106.8,
  });
  assert.equal(pngAccepted.success, true);
});

test("RTDB rate limiter enforces fixed window quota and returns retryAfterSeconds", async () => {
  const seed = { action: "unit_test_login", ip: "198.51.100.7", identifier: "demo" };
  const first = await rateLimit.checkRateLimit(seed, 2, 60);
  const second = await rateLimit.checkRateLimit(seed, 2, 60);
  const third = await rateLimit.checkRateLimit(seed, 2, 60);

  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 1);
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 0);
  assert.equal(third.allowed, false);
  assert.ok(third.retryAfterSeconds >= 1);
});

test("RTDB indexed query helpers filter by equality and date range", async () => {
  await rtdb.rtdbMultiUpdate({
    "attendance/att_q1": { id: "att_q1", userId: "u-q1", tanggal: "2026-04-01" },
    "attendance/att_q2": { id: "att_q2", userId: "u-q1", tanggal: "2026-04-05" },
    "attendance/att_q3": { id: "att_q3", userId: "u-q2", tanggal: "2026-04-10" },
  });

  const byUser = await rtdb.rtdbQueryByChildEqual("attendance", "userId", "u-q1");
  assert.deepEqual(Object.keys(byUser).sort(), ["att_q1", "att_q2"]);

  const byRange = await rtdb.rtdbQueryByChildRange("attendance", "tanggal", {
    startAt: "2026-04-02",
    endAt: "2026-04-09",
  });
  assert.deepEqual(Object.keys(byRange), ["att_q2"]);
});

test("getStorageMode fails fast on Vercel production without Firebase RTDB URL", () => {
  const prevVercel = process.env.VERCEL;
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevMode = process.env.KURIR_STORAGE_MODE;
  const prevLocalPath = process.env.KURIR_LOCAL_RTDB_PATH;
  try {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "production";
    delete process.env.KURIR_STORAGE_MODE;
    delete process.env.KURIR_LOCAL_RTDB_PATH;
    assert.equal(rtdb.isVercelProductionWithoutFirebase(), true);
    assert.throws(() => rtdb.getStorageMode(), /Vercel Production/i);
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;
    if (prevMode === undefined) delete process.env.KURIR_STORAGE_MODE;
    else process.env.KURIR_STORAGE_MODE = prevMode;
    if (prevLocalPath === undefined) delete process.env.KURIR_LOCAL_RTDB_PATH;
    else process.env.KURIR_LOCAL_RTDB_PATH = prevLocalPath;
  }
});
