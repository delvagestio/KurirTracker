import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-owner-mgmt-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const authService = await import("../src/services/auth.service.ts");
const courierService =
  await import("../src/services/courier-settings.service.ts");
const shiftProfileService =
  await import("../src/services/shift-profile.service.ts");
const scheduleService = await import("../src/services/schedule.service.ts");
const { seedTestRtdb } = await import("./fixtures/seed-rtdb.mjs");

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("owner manages courier CRUD (add, edit profile, deactivate, delete) and geo-tagging + shift profile linkage", async () => {
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();
  const users = Object.values(await rtdb.rtdbGet("users"));
  const owner = users.find((u) => u.role === "administrator");
  assert.ok(owner);

  const rbacRes = await courierService.createManagedCourier(owner, {
    name: "Kurir RBAC",
    email: "kurir.rbac@kurir.local",
    phone: "081234569990",
    area: "Jakarta Pusat",
    temporaryPassword: "TempPassword#8",
  });
  assert.equal("courier" in rbacRes, true);
  const rbacLogin = await authService.loginWithCredentials(
    "kurir.rbac@kurir.local",
    "TempPassword#8",
  );
  assert.ok(rbacLogin);
  const courier = rbacLogin.user;

  // 1. Shift Profiles CRUD + RBAC
  const courierDeniedSp = await shiftProfileService.createShiftProfile(
    courier,
    {
      name: "Illegal Shift",
      startTime: "08:00",
      endTime: "16:00",
      toleranceMinutes: 10,
      workDays: [1, 2, 3],
    },
  );
  assert.equal("error" in courierDeniedSp, true);
  assert.equal(courierDeniedSp.status, 403);

  const spCreate = await shiftProfileService.createShiftProfile(owner, {
    name: "Shift Tendean",
    startTime: "09:00",
    endTime: "18:00",
    toleranceMinutes: 10,
    workDays: [1, 2, 3, 4, 5],
    description: "Area Tendean & Mampang",
    workLocation: {
      name: "Hub Tendean",
      lat: -6.2401,
      lng: 106.8241,
      radiusMeters: 250,
    },
  });
  assert.equal("profile" in spCreate, true);
  assert.equal(spCreate.profile.name, "Shift Tendean");

  const spUpdate = await shiftProfileService.updateShiftProfile(
    owner,
    spCreate.profile.id,
    { toleranceMinutes: 20 },
  );
  assert.equal("profile" in spUpdate, true);
  assert.equal(spUpdate.profile.toleranceMinutes, 20);

  // 2. Owner creates a new courier
  const created = await courierService.createManagedCourier(owner, {
    name: "Andi Wijaya",
    username: "andi.wijaya",
    email: "andi.wijaya@kurir.local",
    phone: "081234569991",
    area: "Jakarta Selatan",
    vehicle: "Motor - B 9001 XYZ",
    temporaryPassword: "TempPassword#9",
  });
  assert.equal("courier" in created, true);
  const newId = created.courier.id;

  // 3. Owner edits courier profile (employeeId, email, phone, area) and updates userIndex
  const courierDeniedEdit = await courierService.updateManagedCourierProfile(
    courier,
    newId,
    { employeeId: "KTR-HACK" },
  );
  assert.equal("error" in courierDeniedEdit, true);
  assert.equal(courierDeniedEdit.status, 403);

  const edited = await courierService.updateManagedCourierProfile(
    owner,
    newId,
    {
      employeeId: "KTR-8899",
      name: "Andi Wijaya Updated",
      email: "andi.updated@kurir.local",
      phone: "081234569992",
      area: "Jakarta Barat",
      dailyRate: 175000,
    },
  );
  assert.equal("courier" in edited, true);
  assert.equal(edited.courier.employeeId, "KTR-8899");
  assert.equal(edited.courier.name, "Andi Wijaya Updated");
  assert.equal(edited.courier.email, "andi.updated@kurir.local");

  const oldEmailLogin = await authService.loginWithCredentials(
    "andi.wijaya@kurir.local",
    "TempPassword#9",
  );
  assert.equal(oldEmailLogin, null);

  const newEmailLogin = await authService.loginWithCredentials(
    "andi.updated@kurir.local",
    "TempPassword#9",
  );
  assert.ok(newEmailLogin);

  // 4. Owner configures geo-tagging workLocation + checkpoints + shiftProfile on the courier
  const settingsSaved = await courierService.updateManagedCourierSettings(
    owner,
    newId,
    {
      shiftProfileId: spCreate.profile.id,
      shiftProfileName: spCreate.profile.name,
      defaultStartTime: "09:00",
      defaultEndTime: "18:00",
      workLocation: {
        name: "Hub Tendean",
        lat: -6.2401,
        lng: 106.8241,
        radiusMeters: 250,
      },
      checkpoints: [
        {
          name: "Gerbang Tendean",
          lat: -6.2401,
          lng: 106.8241,
          radiusMeters: 250,
          purpose: "both",
          active: true,
        },
      ],
    },
  );
  assert.equal("courier" in settingsSaved, true);

  const overview = await scheduleService.getMyScheduleOverview(
    newEmailLogin.user,
    7,
  );
  assert.equal("today" in overview, true);
  assert.equal(overview.defaultShift?.label, "Shift Tendean");
  assert.equal(overview.workLocation?.name, "Hub Tendean");
  assert.equal(overview.checkpoints?.length, 1);

  // 5. Owner deactivates and reactivates courier
  const deactivated = await courierService.updateManagedCourierStatus(
    owner,
    newId,
    { active: false, reason: "Cuti panjang" },
  );
  assert.equal("courier" in deactivated, true);
  assert.equal(deactivated.courier.active, false);

  const reactivated = await courierService.updateManagedCourierStatus(
    owner,
    newId,
    { active: true },
  );
  assert.equal("courier" in reactivated, true);
  assert.equal(reactivated.courier.active, true);

  // 6. Owner permanently deletes courier
  const deleted = await courierService.deleteManagedCourier(owner, newId);
  assert.equal("ok" in deleted, true);

  const loginAfterDelete = await authService.loginWithCredentials(
    "andi.updated@kurir.local",
    "TempPassword#9",
  );
  assert.equal(loginAfterDelete, null);

  // 7. Owner deletes shift profile
  const spDelete = await shiftProfileService.deleteShiftProfile(
    owner,
    spCreate.profile.id,
  );
  assert.equal("ok" in spDelete, true);
});
