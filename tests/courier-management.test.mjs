import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-mgmt-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const authService = await import("../src/services/auth.service.ts");
const courierService = await import(
  "../src/services/courier-settings.service.ts"
);
const { seedTestRtdb } = await import("./fixtures/seed-rtdb.mjs");

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("courier management enforces owner guard, saves settings/locations/checkpoints, and blocks deactivated courier login", async () => {
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();
  const users = Object.values(await rtdb.rtdbGet("users"));
  const owner = users.find((u) => u.role === "administrator");
  assert.ok(owner);

  const seedCourierRes = await courierService.createManagedCourier(owner, {
    name: "Existing Courier",
    email: "existing.courier@kurir.local",
    phone: "081234560000",
    area: "Jakarta Pusat",
    temporaryPassword: "TempPassword#0",
  });
  assert.equal("courier" in seedCourierRes, true);
  const existingCourierLogin = await authService.loginWithCredentials(
    "existing.courier@kurir.local",
    "TempPassword#0",
  );
  assert.ok(existingCourierLogin);
  const existingCourier = existingCourierLogin.user;

  // Courier cannot list/manage couriers (403)
  const deniedList = await courierService.listManagedCouriers(existingCourier);
  assert.equal("error" in deniedList, true);
  assert.equal(deniedList.status, 403);

  const deniedCreate = await courierService.createManagedCourier(
    existingCourier,
    {
      name: "Illegal Courier",
      email: "illegal@kurir.local",
      phone: "081299998888",
      area: "Jakarta",
      temporaryPassword: "password123",
    },
  );
  assert.equal("error" in deniedCreate, true);
  assert.equal(deniedCreate.status, 403);

  // Owner creates a new courier with work location and checkpoint
  const created = await courierService.createManagedCourier(owner, {
    name: "Rizky Pratama",
    email: "rizky.pratama@kurir.local",
    phone: "081234560001",
    area: "Jakarta Selatan",
    dailyRate: 150000,
    invoicingRate: 185000,
    temporaryPassword: "TempPassword#1",
    workDays: [1, 2, 3, 4, 5],
    defaultStartTime: "08:00",
    defaultEndTime: "17:00",
    workLocation: {
      name: "Hub Kemang",
      lat: -6.2607,
      lng: 106.8133,
      radiusMeters: 200,
    },
    checkpoints: [
      {
        name: "Gerbang Gudang Kemang",
        lat: -6.2609,
        lng: 106.8135,
        radiusMeters: 100,
        purpose: "both",
        active: true,
      },
    ],
  });
  assert.equal("courier" in created, true);
  const courierId = created.courier.id;
  assert.equal(created.courier.active, true);
  assert.equal(created.courier.dailyRate, 150000);
  assert.equal(created.courier.invoicingRate, 185000);
  assert.equal(created.courier.mustChangePassword, true);
  assert.equal(created.courier.settings.workDays.length, 5);
  assert.equal(created.courier.settings.workLocation?.name, "Hub Kemang");
  assert.equal(created.courier.settings.checkpoints.length, 1);

  // Duplicate email is rejected with 409
  const dup = await courierService.createManagedCourier(owner, {
    name: "Dup Rizky",
    email: "rizky.pratama@kurir.local",
    phone: "081234560002",
    area: "Jakarta",
    temporaryPassword: "TempPassword#1",
  });
  assert.equal("error" in dup, true);
  assert.equal(dup.status, 409);

  // New courier can log in with temporary password
  const loginOk = await authService.loginWithCredentials(
    "rizky.pratama@kurir.local",
    "TempPassword#1",
  );
  assert.ok(loginOk);
  assert.equal(loginOk.user.id, courierId);
  assert.equal("invoicingRate" in loginOk.user, false);

  // Owner updates work hours & checkpoints
  const updated = await courierService.updateManagedCourierSettings(
    owner,
    courierId,
    {
      defaultStartTime: "07:30",
      defaultEndTime: "16:30",
      lateToleranceMinutes: 10,
    },
  );
  assert.equal("courier" in updated, true);
  assert.equal(updated.courier.settings.defaultStartTime, "07:30");
  assert.equal(updated.courier.settings.lateToleranceMinutes, 10);

  // Owner deactivates courier -> revokes active session & blocks login
  const deactivated = await courierService.updateManagedCourierStatus(
    owner,
    courierId,
    { active: false, reason: "Resign sementara" },
  );
  assert.equal("courier" in deactivated, true);
  assert.equal(deactivated.courier.active, false);
  assert.ok(deactivated.revokedSessions >= 1);

  const sessionAfterDeactivate = await authService.verifySessionToken(
    loginOk.token,
  );
  assert.equal(sessionAfterDeactivate, null);

  const loginBlocked = await authService.loginWithCredentials(
    "rizky.pratama@kurir.local",
    "TempPassword#1",
  );
  assert.equal(loginBlocked, null);

  // Owner reactivates & resets password -> courier logs in with new password
  await courierService.updateManagedCourierStatus(owner, courierId, {
    active: true,
  });
  const reset = await courierService.resetManagedCourierPassword(
    owner,
    courierId,
    { temporaryPassword: "NewPassword#2", mustChangePassword: true },
  );
  assert.equal("courierId" in reset, true);

  const oldPwFail = await authService.loginWithCredentials(
    "rizky.pratama@kurir.local",
    "TempPassword#1",
  );
  assert.equal(oldPwFail, null);

  const newPwOk = await authService.loginWithCredentials(
    "rizky.pratama@kurir.local",
    "NewPassword#2",
  );
  assert.ok(newPwOk);
});
