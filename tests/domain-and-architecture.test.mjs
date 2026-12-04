import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-domain-arch-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
process.env.KURIR_DISABLE_OSRM = "1";
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const { workLocationProfileIdParamSchema } =
  await import("../src/validators/kurir.ts");
const attendanceDomain = await import("../src/lib/domain/attendance-domain.ts");
const userDomain = await import("../src/lib/domain/user-domain.ts");
const scheduleHelpers = await import("../src/lib/schedule-helpers.ts");
const routeChain = await import("../src/lib/route-chain.ts");
const kurirService = await import("../src/services/kurir.service.ts");
const checkpointService =
  await import("../src/services/checkpoint-log.service.ts");
const { seedTestRtdb } = await import("./fixtures/seed-rtdb.mjs");

const SAMPLE_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("workLocationProfileIdParamSchema validates safe IDs and rejects traversal or invalid characters", () => {
  const validIds = ["all-area", "wlp_1760000000_abc", "hub-jkt-01"];
  for (const id of validIds) {
    assert.equal(
      workLocationProfileIdParamSchema.safeParse(id).success,
      true,
      id,
    );
  }

  const invalidIds = [
    "",
    "ab",
    "../users",
    "wlp/bad",
    "id with spaces",
    "a".repeat(129),
  ];
  for (const id of invalidIds) {
    assert.equal(
      workLocationProfileIdParamSchema.safeParse(id).success,
      false,
      id,
    );
  }
});

test("attendance-domain respects zero invoicingRate and redacts invoicing fields when includeInvoicing=false", () => {
  const usersMap = {
    kur_1: {
      id: "kur_1",
      name: "Budi",
      username: "budi",
      email: "budi@example.com",
      phone: "081234567890",
      employeeId: "KUR-001",
      role: "kurir",
      area: "Jakarta Selatan",
      position: "Kurir",
      vehicle: "Motor Sedang",
      avatarUrl: "/logo-icon.png",
      tarifPerJam: 18750,
      dailyRate: 150000,
      invoicingRate: 250000,
      statusAktif: true,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    },
  };

  const baseRecord = {
    id: "att_1",
    shiftId: "shift_1",
    userId: "kur_1",
    courierName: "Budi",
    employeeId: "KUR-001",
    date: "2026-12-04",
    clockInAt: "2026-12-04T01:00:00.000Z",
    clockOutAt: "2026-12-04T09:00:00.000Z",
    clockInLat: -6.2,
    clockInLng: 106.8,
    clockInAddress: "Hub",
    clockInPhoto: SAMPLE_PNG,
    clockOutLat: -6.2,
    clockOutLng: 106.8,
    clockOutAddress: "Hub",
    clockOutPhoto: SAMPLE_PNG,
    fotoVerifikasi: SAMPLE_PNG,
    slaStatus: "on_time",
    lateMinutes: 0,
    dailyRate: 150000,
    invoicingRate: 0,
  };

  const ownerView = attendanceDomain.enrichAttendanceRecord(
    baseRecord,
    usersMap,
    false,
    "2026-12-04",
    true,
  );
  assert.equal(ownerView.invoicingFee, 0);
  assert.equal(ownerView.dailyFee, 150000);
  assert.equal(ownerView.durationHours, 8);

  const courierView = attendanceDomain.enrichAttendanceRecord(
    baseRecord,
    usersMap,
    false,
    "2026-12-04",
    false,
  );
  assert.equal("invoicingFee" in courierView, false);
  assert.equal("invoicingRate" in courierView, false);
  assert.equal(courierView.dailyFee, 150000);
});

test("deleteCheckpointScan never leaks invoicingFee or invoicingRate to kurir", async () => {
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();

  const usersRaw = await rtdb.rtdbGet("users");
  const courier = Object.values(usersRaw)
    .map((u) => rtdb.normalizeUser(u, u.id))
    .find((u) => u.role === "kurir");
  assert.ok(courier);

  // Set explicit invoicingRate different from dailyRate to verify non-leakage
  await rtdb.rtdbMultiUpdate({
    [`users/${courier.id}/invoicingRate`]: 300000,
    [`courierSettings/${courier.id}`]: {
      courierId: courier.id,
      workLocationProfileId: "all-area",
      workLocationProfileName: "All Area",
      workLocation: null,
      checkpoints: [],
    },
  });

  const now = new Date("2026-12-04T02:00:00.000Z");
  const ciRes = await kurirService.performClockIn(
    courier,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.2,
      lng: 106.8,
      accuracy: 10,
      addressLabel: "Hub Selatan",
    },
    { now },
  );
  assert.equal("record" in ciRes, true);

  const cpRes = await checkpointService.createCheckpointScan(
    courier,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.21,
      lng: 106.81,
      accuracy: 10,
      locationLabel: "Outlet A",
    },
    { now: new Date("2026-12-04T03:00:00.000Z") },
  );
  assert.equal("record" in cpRes, true);

  const delRes = await checkpointService.deleteCheckpointScan(
    courier,
    cpRes.record.id,
    { now: new Date("2026-12-04T03:05:00.000Z") },
  );
  assert.equal("error" in delRes, false);
  assert.ok(delRes.updatedShift);
  assert.equal("invoicingFee" in delRes.updatedShift, false);
  assert.equal("invoicingRate" in delRes.updatedShift, false);
});

test("resolveScheduleWindow returns 7 inclusive days for daysAhead=7 and respects month/range", () => {
  const days7 = scheduleHelpers.resolveScheduleWindow({
    todayYmd: "2026-12-04",
    daysAhead: 7,
  });
  assert.equal(days7.startDate, "2026-12-04");
  assert.equal(days7.endDate, "2026-12-10");
  assert.equal(
    scheduleHelpers.countDaysInclusive(days7.startDate, days7.endDate),
    7,
  );
  assert.equal(days7.mode, "week");

  const monthWin = scheduleHelpers.resolveScheduleWindow({
    todayYmd: "2026-12-04",
    month: "2026-12",
  });
  assert.equal(monthWin.startDate, "2026-12-01");
  assert.equal(monthWin.endDate, "2026-12-06");
  assert.equal(monthWin.mode, "week");

  const rangeWin = scheduleHelpers.resolveScheduleWindow({
    todayYmd: "2026-12-04",
    startDate: "2026-12-01",
    endDate: "2026-12-20",
  });
  assert.equal(rangeWin.startDate, "2026-12-01");
  assert.equal(rangeWin.endDate, "2026-12-20");
  assert.equal(rangeWin.mode, "range");
});

test("route-chain append, rebuild on delete, and close work deterministically with mock calculator", async () => {
  let calls = 0;
  const mockCalc = async () => {
    calls += 1;
    return { distanceMeters: 500, method: "road" };
  };

  const openShift = {
    id: "att_mock",
    shiftId: "sh_mock",
    userId: "u1",
    date: "2026-12-04",
    clockInAt: "2026-12-04T01:00:00.000Z",
    clockOutAt: null,
    clockInLat: -6.2,
    clockInLng: 106.8,
    clockInAddress: "Hub",
    clockInPhoto: SAMPLE_PNG,
    clockOutLat: null,
    clockOutLng: null,
    clockOutAddress: null,
    clockOutPhoto: null,
    fotoVerifikasi: SAMPLE_PNG,
    slaStatus: "on_time",
    lateMinutes: 0,
  };

  const app1 = await routeChain.appendCheckpointToRoute({
    openShift,
    existingCheckpoints: [],
    checkpoint: {
      id: "cp1",
      userId: "u1",
      courierName: "Budi",
      employeeId: "KUR-001",
      lat: -6.21,
      lng: 106.81,
      accuracy: 8,
      locationLabel: "Point 1",
      note: null,
      photoDataUrl: SAMPLE_PNG,
      nowIso: "2026-12-04T02:00:00.000Z",
      date: "2026-12-04",
    },
    calculateDistance: mockCalc,
  });
  assert.equal(app1.checkpointCount, 1);
  assert.equal(app1.totalDistanceMeters, 500);

  const app2 = await routeChain.appendCheckpointToRoute({
    openShift: app1.updatedAttendance,
    existingCheckpoints: [app1.record],
    checkpoint: {
      id: "cp2",
      userId: "u1",
      courierName: "Budi",
      employeeId: "KUR-001",
      lat: -6.22,
      lng: 106.82,
      accuracy: 8,
      locationLabel: "Point 2",
      note: null,
      photoDataUrl: SAMPLE_PNG,
      nowIso: "2026-12-04T03:00:00.000Z",
      date: "2026-12-04",
    },
    calculateDistance: mockCalc,
  });
  assert.equal(app2.checkpointCount, 2);
  assert.equal(app2.totalDistanceMeters, 1000);

  const closed = await routeChain.closeRouteWithClockOut({
    openShift: app2.updatedAttendance,
    shiftCheckpoints: [app1.record, app2.record],
    clockOut: {
      lat: -6.2,
      lng: 106.8,
      address: "Hub",
      nowIso: "2026-12-04T09:00:00.000Z",
    },
    calculateDistance: mockCalc,
  });
  assert.equal(closed.totalDistanceMeters, 1500);
  assert.equal(closed.routeLegs.length, 4);

  const rebuilt = await routeChain.rebuildRouteAfterCheckpointChange({
    shift: {
      ...app2.updatedAttendance,
      clockOutAt: "2026-12-04T09:00:00.000Z",
      clockOutLat: -6.2,
      clockOutLng: 106.8,
      clockOutAddress: "Hub",
      returnLegDistanceMeters: closed.returnLegDistanceMeters,
      returnLegMethod: closed.returnLegMethod,
    },
    originalCheckpoints: [app1.record, app2.record],
    deletedCheckpointId: "cp1",
    calculateDistance: mockCalc,
  });
  assert.equal(rebuilt.updatedShift.checkpointCount, 1);
  assert.equal(rebuilt.changedCheckpoints.length, 1);
  assert.equal(rebuilt.changedCheckpoints[0].id, "cp2");
  assert.equal(rebuilt.changedCheckpoints[0].sequence, 1);
  assert.equal(rebuilt.updatedShift.totalDistanceMeters, 1000);
  assert.ok(calls >= 4);
});

test("user-domain resolveAllAreaMode and computeProfileCompletenessPct behave consistently", async () => {
  assert.equal(
    await userDomain.resolveAllAreaMode(
      { workLocation: null, workLocationProfileId: "all-area" },
      async () => null,
    ),
    true,
  );
  assert.equal(
    await userDomain.resolveAllAreaMode(
      {
        workLocation: { lat: -6.2, lng: 106.8, radiusMeters: 150, name: "Hub" },
        workLocationProfileId: "custom",
      },
      async () => ({ isAllArea: true }),
    ),
    false,
  );
  assert.equal(
    userDomain.computeProfileCompletenessPct({
      name: "Budi",
      email: "budi@example.com",
      phone: "081234567890",
      area: "Jakarta",
    }),
    50,
  );
});
