import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-cp-area-shift-"));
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
const checkpointAreaService = await import(
  "../src/services/checkpoint-area-profile.service.ts"
);
const shiftProfileService = await import(
  "../src/services/shift-profile.service.ts"
);
const checkpointLogService = await import(
  "../src/services/checkpoint-log.service.ts"
);
const kurirService = await import("../src/services/kurir.service.ts");
const scheduleService = await import("../src/services/schedule.service.ts");
const { createCheckpointAreaProfileSchema } = await import(
  "../src/validators/kurir.ts"
);
const { ALL_AREA_CHECKPOINT_PROFILE_ID } = await import(
  "../src/types/courier-settings.ts"
);

const SAMPLE_PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("checkpoint-area-profile CRUD, RBAC, and checkpoint scan radius enforcement", async () => {
  const { seedTestRtdb } = await import("./fixtures/seed-rtdb.mjs");
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();

  const users = Object.values(await rtdb.rtdbGet("users"));
  const owner = users.find((u) => u.role === "administrator");
  assert.ok(owner);

  const courierRes = await courierService.createManagedCourier(owner, {
    name: "Kurir Checkpoint Area",
    email: "cp.area.courier@kurir.local",
    phone: "081234500111",
    area: "Jakarta Selatan",
    temporaryPassword: "TempPassword#1",
  });
  assert.equal("courier" in courierRes, true);

  const login = await authService.loginWithCredentials(
    "cp.area.courier@kurir.local",
    "TempPassword#1",
  );
  assert.ok(login);
  const courier = login.user;

  // Zod rejects non-All-Area without coordinates/radius
  const badArea = createCheckpointAreaProfileSchema.safeParse({
    name: "Zona Invalid",
    isAllArea: false,
  });
  assert.equal(badArea.success, false);

  // Courier forbidden from creating checkpoint area profiles
  const denied = await checkpointAreaService.createCheckpointAreaProfile(
    courier,
    {
      name: "Illegal Zone",
      isAllArea: true,
    },
  );
  assert.equal("error" in denied, true);
  assert.equal(denied.status, 403);

  // Owner creates 2 specific zones + 1 All Area zone
  const zoneA = await checkpointAreaService.createCheckpointAreaProfile(owner, {
    name: "Zona Tebet",
    isAllArea: false,
    lat: -6.2297,
    lng: 106.8575,
    radiusMeters: 200,
    description: "Area Drop Tebet",
  });
  assert.equal("profile" in zoneA, true);

  const zoneB = await checkpointAreaService.createCheckpointAreaProfile(owner, {
    name: "Zona Kemang",
    isAllArea: false,
    lat: -6.2606,
    lng: 106.8141,
    radiusMeters: 250,
    description: "Area Drop Kemang",
  });
  assert.equal("profile" in zoneB, true);

  const zoneAll = await checkpointAreaService.createCheckpointAreaProfile(
    owner,
    {
      name: "Zona Bebas",
      isAllArea: true,
    },
  );
  assert.equal("profile" in zoneAll, true);

  // Update works
  const updA = await checkpointAreaService.updateCheckpointAreaProfile(
    owner,
    zoneA.profile.id,
    { radiusMeters: 300 },
  );
  assert.equal("profile" in updA, true);
  assert.equal(updA.profile.radiusMeters, 300);

  // List shows default All Area first + 3 custom profiles
  const listed = await checkpointAreaService.listCheckpointAreaProfiles(owner);
  assert.equal("profiles" in listed, true);
  assert.equal(listed.profiles.length, 4);
  assert.equal(listed.profiles[0].id, ALL_AREA_CHECKPOINT_PROFILE_ID);
  assert.equal(listed.profiles[0].isDefault, true);
  assert.equal(listed.profiles[0].isAllArea, true);

  // Default All Area cannot be updated or deleted
  const updDefault = await checkpointAreaService.updateCheckpointAreaProfile(
    owner,
    ALL_AREA_CHECKPOINT_PROFILE_ID,
    { name: "Diubah" },
  );
  assert.equal("error" in updDefault, true);
  assert.equal(updDefault.status, 400);

  const delDefault = await checkpointAreaService.deleteCheckpointAreaProfile(
    owner,
    ALL_AREA_CHECKPOINT_PROFILE_ID,
  );
  assert.equal("error" in delDefault, true);
  assert.equal(delDefault.status, 400);

  // Courier clocks in (All Area default)
  const fixedClockInNow = new Date("2026-12-04T01:00:00.000Z"); // 08:00 WIB
  const clockInRes = await kurirService.performClockIn(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.2297,
      lng: 106.8575,
      accuracy: 10,
      address: "Tebet",
    },
    { now: fixedClockInNow },
  );
  assert.equal("record" in clockInRes, true);

  // Assign Zone A + Zone B to courier
  const assignRes = await courierService.updateManagedCourierSettings(
    owner,
    courier.id,
    {
      checkpointAreaProfileIds: [zoneA.profile.id, zoneB.profile.id],
    },
  );
  assert.equal("courier" in assignRes, true);

  // Overview exposes assigned checkpointAreaProfiles
  const overview = await scheduleService.getMyScheduleOverview(courier, {
    now: fixedClockInNow,
  });
  assert.equal("checkpointAreaProfiles" in overview, true);
  assert.equal(overview.checkpointAreaProfiles.length, 2);

  // Checkpoint outside both Zone A and Zone B -> 422
  const outScan = await checkpointLogService.createCheckpointScan(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.1754,
      lng: 106.8272, // Monas (~6km away)
      accuracy: 12,
      locationLabel: "Monas Luar Zona",
    },
    { now: new Date("2026-12-04T02:00:00.000Z") },
  );
  assert.equal("error" in outScan, true);
  assert.equal(outScan.status, 422);

  // Checkpoint inside Zone B radius -> succeeds!
  const inZoneBScan = await checkpointLogService.createCheckpointScan(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.2607,
      lng: 106.8142,
      accuracy: 12,
      locationLabel: "Drop Kemang Barat",
    },
    { now: new Date("2026-12-04T02:05:00.000Z") },
  );
  assert.equal("record" in inZoneBScan, true);

  // Assigning an All Area profile allows scanning anywhere
  await courierService.updateManagedCourierSettings(owner, courier.id, {
    checkpointAreaProfileIds: [zoneAll.profile.id],
  });
  const anyScan = await checkpointLogService.createCheckpointScan(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.1754,
      lng: 106.8272,
      accuracy: 12,
      locationLabel: "Monas Zona Bebas",
    },
    { now: new Date("2026-12-04T02:10:00.000Z") },
  );
  assert.equal("record" in anyScan, true);

  // Unassigning all areas also allows scanning anywhere
  await courierService.updateManagedCourierSettings(owner, courier.id, {
    checkpointAreaProfileIds: [],
  });
  const unassignedScan = await checkpointLogService.createCheckpointScan(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.3,
      lng: 106.9,
      accuracy: 15,
      locationLabel: "Bekasi Bebas",
    },
    { now: new Date("2026-12-04T02:15:00.000Z") },
  );
  assert.equal("record" in unassignedScan, true);

  // Delete All Area profile works
  const delRes = await checkpointAreaService.deleteCheckpointAreaProfile(
    owner,
    zoneAll.profile.id,
  );
  assert.equal("ok" in delRes, true);

  // Assigning default All Area profile allows scanning anywhere
  await courierService.updateManagedCourierSettings(owner, courier.id, {
    checkpointAreaProfileIds: [ALL_AREA_CHECKPOINT_PROFILE_ID],
  });
  const defaultAllAreaScan = await checkpointLogService.createCheckpointScan(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.19,
      lng: 106.82,
      accuracy: 10,
      locationLabel: "Default All Area Check",
    },
    { now: new Date("2026-12-04T02:20:00.000Z") },
  );
  assert.equal("record" in defaultAllAreaScan, true);

  // Deleting a custom area cleans up its ID from assigned courier settings
  await courierService.updateManagedCourierSettings(owner, courier.id, {
    checkpointAreaProfileIds: [zoneA.profile.id, zoneB.profile.id],
  });
  const delZoneB = await checkpointAreaService.deleteCheckpointAreaProfile(
    owner,
    zoneB.profile.id,
  );
  assert.equal("ok" in delZoneB, true);
  const courierSettingsAfterDelete = await rtdb.rtdbGet(
    `courierSettings/${courier.id}`,
  );
  assert.deepEqual(courierSettingsAfterDelete.checkpointAreaProfileIds, [
    zoneA.profile.id,
  ]);
});

test("shift-profile multi-locations validate separate clock-in and clock-out geofences with fallback", async () => {
  await rtdb.ensureRtdbSeeded();
  const users = Object.values(await rtdb.rtdbGet("users"));
  const owner = users.find((u) => u.role === "administrator");
  assert.ok(owner);

  const courierRes = await courierService.createManagedCourier(owner, {
    name: "Kurir Multi Shift",
    email: "multi.shift@kurir.local",
    phone: "081234500222",
    area: "All Area",
    temporaryPassword: "TempPassword#2",
  });
  assert.equal("courier" in courierRes, true);

  const login = await authService.loginWithCredentials(
    "multi.shift@kurir.local",
    "TempPassword#2",
  );
  assert.ok(login);
  const courier = login.user;

  // Shift profile with 3 locations: 2 clock-in locations + 1 separate clock-out location
  const spRes = await shiftProfileService.createShiftProfile(owner, {
    name: "Shift Gudang -> Hub Akhir",
    startTime: "08:00",
    endTime: "17:00",
    toleranceMinutes: 15,
    workDays: [1, 2, 3, 4, 5, 6],
    locations: [
      {
        id: "loc-in-1",
        name: "Gudang Pagi A",
        lat: -6.2,
        lng: 106.8,
        radiusMeters: 150,
        purpose: "clock-in",
      },
      {
        id: "loc-in-2",
        name: "Gudang Pagi B",
        lat: -6.21,
        lng: 106.81,
        radiusMeters: 150,
        purpose: "clock-in",
      },
      {
        id: "loc-out-1",
        name: "Hub Bongkar Sore",
        lat: -6.25,
        lng: 106.85,
        radiusMeters: 200,
        purpose: "clock-out",
      },
    ],
  });
  assert.equal("profile" in spRes, true);
  assert.equal(spRes.profile.locations?.length, 3);

  await courierService.updateManagedCourierSettings(owner, courier.id, {
    shiftProfileId: spRes.profile.id,
    shiftProfileName: spRes.profile.name,
  });

  const overview = await scheduleService.getMyScheduleOverview(courier, {
    now: new Date("2026-12-04T01:00:00.000Z"),
  });
  assert.equal(overview.shiftLocations?.length, 3);

  // Clock-In at Hub Bongkar Sore (clock-out only location!) -> blocked 422!
  const wrongIn = await kurirService.performClockIn(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.25,
      lng: 106.85,
      accuracy: 10,
      address: "Salah Lokasi Masuk",
    },
    { now: new Date("2026-12-04T01:00:00.000Z") },
  );
  assert.equal("error" in wrongIn, true);
  assert.equal(wrongIn.status, 422);

  // Clock-In at Gudang Pagi B -> succeeds!
  const okIn = await kurirService.performClockIn(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.21,
      lng: 106.81,
      accuracy: 10,
      address: "Gudang Pagi B",
    },
    { now: new Date("2026-12-04T01:02:00.000Z") },
  );
  assert.equal("record" in okIn, true);

  // Clock-Out back at Gudang Pagi B (clock-in only!) -> blocked 422!
  const wrongOut = await kurirService.performClockOut(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.21,
      lng: 106.81,
      accuracy: 10,
      address: "Salah Lokasi Pulang",
    },
    { now: new Date("2026-12-04T10:00:00.000Z") },
  );
  assert.equal("error" in wrongOut, true);
  assert.equal(wrongOut.status, 422);

  // Clock-Out at Hub Bongkar Sore -> succeeds!
  const okOut = await kurirService.performClockOut(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.25,
      lng: 106.85,
      accuracy: 10,
      address: "Hub Bongkar Sore",
    },
    { now: new Date("2026-12-04T10:05:00.000Z") },
  );
  assert.equal("record" in okOut, true);

  // Update shift profile to have only a clock-in rule; clock-out falls back to courier's All Area setting
  const updShift = await shiftProfileService.updateShiftProfile(
    owner,
    spRes.profile.id,
    {
      locations: [
        {
          id: "loc-in-only",
          name: "Gudang Pagi Saja",
          lat: -6.2,
          lng: 106.8,
          radiusMeters: 150,
          purpose: "clock-in",
        },
      ],
    },
  );
  assert.equal("profile" in updShift, true);
  assert.equal(updShift.profile.locations?.length, 1);

  const day2In = await kurirService.performClockIn(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.2,
      lng: 106.8,
      accuracy: 10,
      address: "Gudang Pagi Saja",
    },
    { now: new Date("2026-12-05T01:00:00.000Z") },
  );
  assert.equal("record" in day2In, true);

  // Clock-Out anywhere succeeds via fallback to courier All Area!
  const day2OutFallback = await kurirService.performClockOut(
    courier,
    {
      photoDataUrl: SAMPLE_PHOTO,
      lat: -6.31,
      lng: 106.95,
      accuracy: 15,
      address: "Lokasi Pulang Bebas",
    },
    { now: new Date("2026-12-05T10:00:00.000Z") },
  );
  assert.equal("record" in day2OutFallback, true);
});
