import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-loc-verify-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const locVerify = await import("../src/lib/location-verification.ts");
const courierService =
  await import("../src/services/courier-settings.service.ts");
const kurirService = await import("../src/services/kurir.service.ts");

const SAMPLE_PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("verifyAttendanceLocation computes valid, outside_radius, location_unavailable (GPS accuracy threshold), and unconfigured", () => {
  const checkpoint = {
    id: "cp-1",
    name: "Hub Jakarta Pusat",
    lat: -6.2,
    lng: 106.8,
    radiusMeters: 150,
    purpose: "both",
    active: true,
  };

  // Valid (inside 150m radius with good GPS accuracy 15m)
  const valid = locVerify.verifyAttendanceLocation({
    lat: -6.2002,
    lng: 106.8001,
    accuracy: 15,
    purpose: "clock-in",
    checkpoints: [checkpoint],
  });
  assert.equal(valid.locationStatus, "valid");
  assert.equal(valid.checkpointId, "cp-1");
  assert.ok(
    typeof valid.distanceMeters === "number" && valid.distanceMeters <= 150,
  );

  // Outside radius (~1.1km away)
  const outside = locVerify.verifyAttendanceLocation({
    lat: -6.21,
    lng: 106.8,
    accuracy: 15,
    purpose: "clock-in",
    checkpoints: [checkpoint],
  });
  assert.equal(outside.locationStatus, "outside_radius");
  assert.ok(
    typeof outside.distanceMeters === "number" && outside.distanceMeters > 150,
  );

  // Inside radius with moderate indoor/Wi-Fi accuracy (200m <= 500m cap) -> valid
  const moderateIndoorGps = locVerify.verifyAttendanceLocation({
    lat: -6.2,
    lng: 106.8,
    accuracy: 200,
    purpose: "clock-in",
    checkpoints: [checkpoint],
  });
  assert.equal(moderateIndoorGps.locationStatus, "valid");

  // Very coarse GPS (> maxAcceptableAccuracy 500m) -> location_unavailable
  const coarseGps = locVerify.verifyAttendanceLocation({
    lat: -6.2,
    lng: 106.8,
    accuracy: 1500,
    purpose: "clock-in",
    checkpoints: [checkpoint],
  });
  assert.equal(coarseGps.locationStatus, "location_unavailable");

  // Explicit locationUnavailable flag -> location_unavailable
  const unavailable = locVerify.verifyAttendanceLocation({
    lat: 0,
    lng: 0,
    accuracy: 0,
    purpose: "clock-in",
    checkpoints: [checkpoint],
    locationUnavailable: true,
  });
  assert.equal(unavailable.locationStatus, "location_unavailable");

  // No checkpoints and no workLocation -> unconfigured
  const unconfigured = locVerify.verifyAttendanceLocation({
    lat: -6.2,
    lng: 106.8,
    accuracy: 10,
    purpose: "clock-in",
    checkpoints: [],
  });
  assert.equal(unconfigured.locationStatus, "unconfigured");

  // Falls back to workLocation when checkpoints is empty
  const fallback = locVerify.verifyAttendanceLocation({
    lat: -6.2,
    lng: 106.8,
    accuracy: 10,
    purpose: "clock-in",
    checkpoints: [],
    workLocation: {
      name: "Hub Utama",
      lat: -6.2,
      lng: 106.8,
      radiusMeters: 100,
    },
  });
  assert.equal(fallback.locationStatus, "valid");
  assert.equal(fallback.checkpointId, "work_location");
});

test("performClockIn & performClockOut enforce geo-tagging radius and record location verification status", async () => {
  const { seedTestRtdb } = await import("./fixtures/seed-rtdb.mjs");
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();
  const users = Object.values(await rtdb.rtdbGet("users"));
  const owner = users.find((u) => u.role === "administrator");
  assert.ok(owner);

  const created = await courierService.createManagedCourier(owner, {
    name: "Kurir Bekasi",
    email: "kurir.bekasi@kurir.local",
    phone: "081288880001",
    area: "Bekasi",
    temporaryPassword: "TempPassword#1",
  });
  assert.equal("courier" in created, true);
  const storedCourier = await rtdb.rtdbGet(`users/${created.courier.id}`);
  assert.ok(storedCourier);
  const courier = rtdb.normalizeUser(storedCourier, created.courier.id);

  // Configure courier checkpoint
  await courierService.updateManagedCourierSettings(owner, courier.id, {
    workLocation: {
      name: "Hub Bekasi",
      lat: -6.2383,
      lng: 106.9756,
      radiusMeters: 120,
    },
    checkpoints: [
      {
        id: "cp-bekasi",
        name: "Pos Masuk Bekasi",
        lat: -6.2383,
        lng: 106.9756,
        radiusMeters: 120,
        purpose: "both",
        active: true,
      },
    ],
  });

  // Clock-in outside radius -> rejected with 422
  const ciOutside = await kurirService.performClockIn(courier, {
    photoDataUrl: SAMPLE_PHOTO,
    lat: -6.25,
    lng: 106.9756,
    accuracy: 18,
    addressLabel: "Luar Area Bekasi",
  });
  assert.equal("error" in ciOutside, true);
  assert.equal(ciOutside.status, 422);

  // Clock-in inside radius -> succeeds with valid status and persists locationNote
  const ci = await kurirService.performClockIn(courier, {
    photoDataUrl: SAMPLE_PHOTO,
    lat: -6.2384,
    lng: 106.9756,
    accuracy: 12,
    addressLabel: "Pos Masuk Bekasi",
    locationNote: "Tiba di pos masuk tepat waktu",
  });
  assert.equal("record" in ci, true);
  assert.equal(ci.record.locationStatus, "valid");
  assert.equal(ci.record.checkpointId, "cp-bekasi");
  assert.equal(ci.record.locationNote, "Tiba di pos masuk tepat waktu");
  assert.ok(
    typeof ci.record.clockInDistanceMeters === "number" &&
      ci.record.clockInDistanceMeters <= 120,
  );

  // Clock-out outside radius -> rejected with 422
  const coOutside = await kurirService.performClockOut(courier, {
    photoDataUrl: SAMPLE_PHOTO,
    lat: -6.25,
    lng: 106.9756,
    accuracy: 15,
    addressLabel: "Luar Area Bekasi",
  });
  assert.equal("error" in coOutside, true);
  assert.equal(coOutside.status, 422);

  // Clock-out inside radius -> succeeds and marks clockOutLocationStatus valid
  const co = await kurirService.performClockOut(courier, {
    photoDataUrl: SAMPLE_PHOTO,
    lat: -6.2384,
    lng: 106.9756,
    accuracy: 12,
    addressLabel: "Pos Masuk Bekasi",
    locationNote: "Selesai shift di Hub Bekasi",
  });
  assert.equal("record" in co, true);
  assert.equal(co.record.locationStatus, "valid");
  assert.equal(co.record.clockOutLocationStatus, "valid");
  assert.equal(co.record.clockOutCheckpointId, "cp-bekasi");
  assert.equal(co.record.locationNote, "Selesai shift di Hub Bekasi");
});
