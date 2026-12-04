import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { NextRequest } from "next/server.js";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-r1-r2-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
process.env.KURIR_DISABLE_OSRM = "1";
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const geo = await import("../src/lib/geo-distance.ts");
const permissions = await import("../src/lib/permissions.ts");
const authService = await import("../src/services/auth.service.ts");
const kurirService = await import("../src/services/kurir.service.ts");
const courierSettingsService =
  await import("../src/services/courier-settings.service.ts");
const checkpointService =
  await import("../src/services/checkpoint-log.service.ts");
const checkpointDeleteRoute =
  await import("../src/app/api/kurir/checkpoints/[checkpointId]/route.ts");
const { seedTestRtdb } = await import("./fixtures/seed-rtdb.mjs");

const SAMPLE_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("R1 helpers: isActiveOpenShiftOnWibDate and getMsUntilNextWibMidnight handle WIB day boundaries accurately", () => {
  const openCases = [
    {
      name: "same-day open shift",
      record: { date: "2026-12-02", clockOutAt: null },
      target: "2026-12-02",
      expected: true,
    },
    {
      name: "prior-day unclosed shift checked on new day",
      record: { date: "2026-12-02", clockOutAt: null },
      target: "2026-12-03",
      expected: false,
    },
    {
      name: "same-day closed shift",
      record: { date: "2026-12-02", clockOutAt: "2026-12-02T10:00:00.000Z" },
      target: "2026-12-02",
      expected: false,
    },
    {
      name: "null record",
      record: null,
      target: "2026-12-03",
      expected: false,
    },
  ];
  for (const tc of openCases) {
    assert.equal(
      geo.isActiveOpenShiftOnWibDate(tc.record, tc.target),
      tc.expected,
      tc.name,
    );
  }

  assert.equal(
    geo.getMsUntilNextWibMidnight(new Date("2026-12-02T23:59:55.000+07:00")),
    5_000,
  );
  assert.equal(
    geo.getMsUntilNextWibMidnight(new Date("2026-12-02T23:59:59.000+07:00")),
    1_000,
  );
  assert.equal(
    geo.getMsUntilNextWibMidnight(new Date("2026-12-03T00:00:00.000+07:00")),
    86_400_000,
  );
  assert.equal(
    geo.getMsUntilNextWibMidnight(new Date("2026-12-03T12:00:00.000+07:00")),
    43_200_000,
  );
});

test("R1 resolveActiveShiftsByUser strictly scopes to targetDate and never carries over prior-day working shifts", () => {
  const raw = {
    "2026-12-02": {
      "usr-delvagestio": {
        shiftId: "shift-old",
        userId: "usr-delvagestio",
        status: "working",
        recordId: "att-old",
        date: "2026-12-02",
        clockInAt: "2026-12-02T01:00:00.000Z",
        clockOutAt: null,
      },
    },
    "usr-legacy": {
      shiftId: "shift-legacy",
      userId: "usr-legacy",
      status: "working",
      recordId: "att-legacy",
      date: "2026-12-02",
      clockInAt: "2026-12-02T01:00:00.000Z",
      clockOutAt: null,
    },
  };

  const onDay1 = rtdb.resolveActiveShiftsByUser(raw, "2026-12-02");
  assert.equal(onDay1["usr-delvagestio"]?.status, "working");
  assert.equal(onDay1["usr-legacy"]?.status, "working");

  const onDay2 = rtdb.resolveActiveShiftsByUser(raw, "2026-12-03");
  assert.equal(onDay2["usr-delvagestio"], undefined);
  assert.equal(onDay2["usr-legacy"], undefined);
});

test("R1 WIB midnight rollover (23:59:59 -> 00:00:00 WIB) resets active status without auto clock-out and preserves history/CSV", async () => {
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();

  const ownerLogin = await authService.loginWithCredentials(
    "owner@kurirtrack.id",
    "password123",
  );
  const courierLogin = await authService.loginWithCredentials(
    "delvagestio",
    "password123",
  );
  assert.ok(ownerLogin && courierLogin);

  // Day 1: Clock-In at 2026-12-02 23:50:00 WIB without Clock-Out
  const day1ClockInAt = new Date("2026-12-02T23:50:00.000+07:00");
  const ciDay1 = await kurirService.performClockIn(
    courierLogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.26152,
      lng: 106.81064,
      accuracy: 10,
      addressLabel: "Gudang Ampera",
    },
    { now: day1ClockInAt },
  );
  assert.equal("record" in ciDay1, true);
  if (!("record" in ciDay1)) return;
  assert.equal(ciDay1.record.date, "2026-12-02");
  assert.equal(ciDay1.record.clockOutAt, null);

  // At 2026-12-02 23:59:59 WIB: still active on Day 1
  const justBeforeMidnight = new Date("2026-12-02T23:59:59.000+07:00");
  const attBefore = await kurirService.listAttendanceRecords(
    courierLogin.user,
    {},
    { now: justBeforeMidnight },
  );
  assert.equal(attBefore.serverDate, "2026-12-02");
  assert.equal(attBefore.currentShift?.id, ciDay1.record.id);
  assert.equal(attBefore.currentShift?.status, "Sedang Bertugas");

  const dupClockIn = await kurirService.performClockIn(
    courierLogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.26152,
      lng: 106.81064,
      accuracy: 10,
      addressLabel: "Gudang Ampera",
    },
    { now: justBeforeMidnight },
  );
  assert.equal("error" in dupClockIn, true);
  if ("error" in dupClockIn) {
    assert.equal(dupClockIn.status, 409);
  }

  const liveBefore = await kurirService.listCouriersWithLiveStatus({
    now: justBeforeMidnight,
  });
  assert.equal(liveBefore[0]?.activeShift?.status, "working");

  // Exact midnight rollover: 2026-12-03 00:00:00 WIB
  const exactMidnight = new Date("2026-12-03T00:00:00.000+07:00");

  // 1. Raw RTDB record MUST NOT be auto clocked-out
  const rawDay1 = await rtdb.rtdbGet(`attendance/${ciDay1.record.id}`);
  assert.equal(rawDay1?.clockOutAt ?? null, null);
  assert.equal(rawDay1?.clockOutLat ?? null, null);
  assert.equal(rawDay1?.clockOutAddress ?? null, null);
  assert.equal(rawDay1?.tipe, "clock_in");

  // 2. listAttendanceRecords returns serverDate = 2026-12-03, currentShift = null, and keeps Day 1 intact
  const attAfter = await kurirService.listAttendanceRecords(
    courierLogin.user,
    { startDate: "2026-12-01", endDate: "2026-12-03" },
    { now: exactMidnight },
  );
  assert.equal(attAfter.serverDate, "2026-12-03");
  assert.equal(attAfter.currentShift, null);
  const preservedDay1 = attAfter.records.find((r) => r.id === ciDay1.record.id);
  assert.ok(preservedDay1);
  assert.equal(preservedDay1.clockOutAt, null);
  assert.equal(preservedDay1.durationHours, null);
  assert.equal(preservedDay1.status, "Tanpa Clock-Out");

  // 3. Owner live status & managed couriers see activeShift === null on Day 2
  const liveAfter = await kurirService.listCouriersWithLiveStatus({
    now: exactMidnight,
  });
  assert.equal(liveAfter[0]?.activeShift, null);

  const managedAfter = await courierSettingsService.listManagedCouriers(
    ownerLogin.user,
    { now: exactMidnight },
  );
  assert.equal("couriers" in managedAfter, true);
  if ("couriers" in managedAfter) {
    assert.equal(managedAfter.couriers[0]?.activeShift, null);
  }

  // 4. Stale Day 1 shift cannot be clocked out or have new checkpoints scanned on Day 2
  const staleOut = await kurirService.performClockOut(
    courierLogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.26152,
      lng: 106.81064,
      accuracy: 10,
      addressLabel: "Gudang Ampera",
    },
    { now: exactMidnight },
  );
  assert.equal("error" in staleOut, true);
  if ("error" in staleOut) {
    assert.equal(staleOut.status, 400);
  }

  const staleCp = await checkpointService.createCheckpointScan(
    courierLogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.25,
      lng: 106.82,
      accuracy: 10,
      locationLabel: "Stale CP",
    },
    { now: exactMidnight },
  );
  assert.equal("error" in staleCp, true);
  if ("error" in staleCp) {
    assert.equal(staleCp.status, 409);
  }

  // 5. Courier CAN Clock-In fresh on Day 2, and Day 1 record stays untouched without clockOutAt
  const ciDay2 = await kurirService.performClockIn(
    courierLogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.26152,
      lng: 106.81064,
      accuracy: 10,
      addressLabel: "Gudang Ampera Day 2",
    },
    { now: exactMidnight },
  );
  assert.equal("record" in ciDay2, true);
  if (!("record" in ciDay2)) return;
  assert.equal(ciDay2.record.date, "2026-12-03");
  assert.notEqual(ciDay2.record.id, ciDay1.record.id);

  const rawDay1AfterDay2In = await rtdb.rtdbGet(
    `attendance/${ciDay1.record.id}`,
  );
  assert.equal(rawDay1AfterDay2In?.clockOutAt ?? null, null);
  assert.equal(rawDay1AfterDay2In?.tipe, "clock_in");

  // 6. Owner CSV report preserves Day 1 unclosed record with empty Clock-Out & Durasi
  const csvRes = await kurirService.exportAttendanceCsvForOwner(
    ownerLogin.user,
    { startDate: "2026-12-02", endDate: "2026-12-03" },
  );
  assert.equal("csv" in csvRes, true);
  if ("csv" in csvRes) {
    const day1Line = csvRes.csv
      .split(/\r?\n/)
      .find((line) => line.startsWith("2026-12-02,"));
    assert.ok(day1Line, "Day 1 row missing from CSV export");
    assert.ok(day1Line.includes("Tanpa Clock-Out"));
    assert.ok(day1Line.includes("Gudang Ampera,,,,"));
  }
});

test("R2 deleteCheckpointScan: active shift re-chaining, last-checkpoint deletion, completed/previous-day shift, and HTTP/RBAC 403/401/404", async () => {
  writeFileSync(
    isolatedRtdbFile,
    JSON.stringify(rtdb.createEmptyRtdbSchema()),
    "utf8",
  );
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();

  // Verify RBAC permissions matrix
  assert.equal(
    permissions.hasPermission("kurir", "checkpoints", "delete-own"),
    true,
  );
  assert.equal(
    permissions.hasPermission("administrator", "checkpoints", "delete-own"),
    false,
  );

  const ownerLogin = await authService.loginWithCredentials(
    "owner@kurirtrack.id",
    "password123",
  );
  assert.ok(ownerLogin);

  // Create a second courier (Courier B) to test cross-courier 403 isolation
  const courierBCreate = await courierSettingsService.createManagedCourier(
    ownerLogin.user,
    {
      name: "Kurir Kedua",
      email: "kurir2@kurirtrack.id",
      phone: "081299990002",
      area: "Jakarta Barat",
      vehicle: "Motor Kecil",
      vehiclePlate: "B 9999 XYZ",
      dailyRate: 150000,
      temporaryPassword: "password123",
    },
  );
  assert.equal("courier" in courierBCreate, true);

  const courierALogin = await authService.loginWithCredentials(
    "delvagestio",
    "password123",
  );
  const courierBLogin = await authService.loginWithCredentials(
    "kurir2@kurirtrack.id",
    "password123",
  );
  assert.ok(courierALogin && courierBLogin);

  // --- Scenario A: Completed previous-day shift (Day 1 = 2026-12-02) ---
  const day1Start = new Date("2026-12-02T09:00:00.000+07:00");
  const day1In = await kurirService.performClockIn(
    courierALogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.26152,
      lng: 106.81064,
      accuracy: 10,
      addressLabel: "Hub Awal",
    },
    { now: day1Start },
  );
  assert.equal("record" in day1In, true);
  if (!("record" in day1In)) return;

  const day1Cp1 = await checkpointService.createCheckpointScan(
    courierALogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.25,
      lng: 106.815,
      accuracy: 10,
      locationLabel: "Day1 CP1",
    },
    { now: new Date("2026-12-02T10:00:00.000+07:00") },
  );
  const day1Cp2 = await checkpointService.createCheckpointScan(
    courierALogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.22,
      lng: 106.825,
      accuracy: 10,
      locationLabel: "Day1 CP2",
    },
    { now: new Date("2026-12-02T11:00:00.000+07:00") },
  );
  assert.equal("record" in day1Cp1 && "record" in day1Cp2, true);
  if (!("record" in day1Cp1) || !("record" in day1Cp2)) return;

  const day1Out = await kurirService.performClockOut(
    courierALogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.26152,
      lng: 106.81064,
      accuracy: 10,
      addressLabel: "Hub Akhir",
    },
    { now: new Date("2026-12-02T17:00:00.000+07:00") },
  );
  assert.equal("record" in day1Out, true);
  if (!("record" in day1Out)) return;
  assert.equal(day1Out.record.checkpointCount, 2);

  // --- Scenario B: Active shift on Today (Day 2 = 2026-12-03) ---
  const day2Now = new Date("2026-12-03T09:00:00.000+07:00");
  const day2In = await kurirService.performClockIn(
    courierALogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.26152,
      lng: 106.81064,
      accuracy: 10,
      addressLabel: "Hub Today",
    },
    { now: day2Now },
  );
  assert.equal("record" in day2In, true);
  if (!("record" in day2In)) return;

  const cp1 = await checkpointService.createCheckpointScan(
    courierALogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.25,
      lng: 106.815,
      accuracy: 10,
      locationLabel: "Today CP1",
    },
    { now: new Date("2026-12-03T09:30:00.000+07:00") },
  );
  const cp2 = await checkpointService.createCheckpointScan(
    courierALogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.23,
      lng: 106.82,
      accuracy: 10,
      locationLabel: "Today CP2 (Wrong)",
    },
    { now: new Date("2026-12-03T10:00:00.000+07:00") },
  );
  const cp3 = await checkpointService.createCheckpointScan(
    courierALogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.21,
      lng: 106.83,
      accuracy: 10,
      locationLabel: "Today CP3",
    },
    { now: new Date("2026-12-03T10:30:00.000+07:00") },
  );
  assert.equal("record" in cp1 && "record" in cp2 && "record" in cp3, true);
  if (!("record" in cp1) || !("record" in cp2) || !("record" in cp3)) return;

  // 1. Authorization checks via HTTP route handler (DELETE /api/kurir/checkpoints/[checkpointId])
  const callDeleteRoute = async (checkpointId, token) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const req = new NextRequest(
      `http://127.0.0.1:3000/api/kurir/checkpoints/${encodeURIComponent(checkpointId)}`,
      { method: "DELETE", headers },
    );
    return checkpointDeleteRoute.DELETE(req, {
      params: Promise.resolve({ checkpointId }),
    });
  };

  // Unauthenticated -> 401
  const unauthRes = await callDeleteRoute(cp2.record.id, null);
  assert.equal(unauthRes.status, 401);

  // Owner/Administrator -> 403
  const ownerAttemptRes = await callDeleteRoute(
    cp2.record.id,
    ownerLogin.token,
  );
  assert.equal(ownerAttemptRes.status, 403);
  assert.ok(await rtdb.rtdbGet(`checkpointLogs/${cp2.record.id}`));

  // Courier B -> 403 (cannot delete Courier A's checkpoint)
  const otherCourierRes = await callDeleteRoute(
    cp2.record.id,
    courierBLogin.token,
  );
  assert.equal(otherCourierRes.status, 403);
  assert.ok(await rtdb.rtdbGet(`checkpointLogs/${cp2.record.id}`));

  // Invalid ID -> 422
  const invalidIdRes = await callDeleteRoute("bad.id!", courierALogin.token);
  assert.equal(invalidIdRes.status, 422);

  // Non-existent ID -> 404
  const notFoundRes = await callDeleteRoute(
    "chk-does-not-exist",
    courierALogin.token,
  );
  assert.equal(notFoundRes.status, 404);

  // 2. Courier A deletes middle CP2 on active shift -> 200 & re-chained
  const delMiddle = await checkpointService.deleteCheckpointScan(
    courierALogin.user,
    cp2.record.id,
    { now: new Date("2026-12-03T10:35:00.000+07:00") },
  );
  assert.equal("deletedCheckpointId" in delMiddle, true);
  if (!("deletedCheckpointId" in delMiddle)) return;

  assert.equal(await rtdb.rtdbGet(`checkpointLogs/${cp2.record.id}`), null);

  const expectedCp1ToCp3 = geo.computeHaversineMeters(
    cp1.record.lat,
    cp1.record.lng,
    cp3.record.lat,
    cp3.record.lng,
  );
  const updatedCp3 = await rtdb.rtdbGet(`checkpointLogs/${cp3.record.id}`);
  assert.equal(updatedCp3?.sequence, 2);
  assert.equal(updatedCp3?.prevLabel, "Today CP1");
  assert.equal(updatedCp3?.distanceFromPrevMeters, expectedCp1ToCp3);
  assert.equal(
    updatedCp3?.cumulativeDistanceMeters,
    (cp1.record.distanceFromPrevMeters ?? 0) + expectedCp1ToCp3,
  );

  const updatedAttToday = await rtdb.rtdbGet(`attendance/${day2In.record.id}`);
  assert.equal(updatedAttToday?.checkpointCount, 2);
  assert.equal(updatedAttToday?.routeLegs?.length, 3);
  assert.deepEqual(
    updatedAttToday?.routeLegs?.map((l) => l.checkpointLogId),
    [null, cp1.record.id, cp3.record.id],
  );
  assert.equal(
    updatedAttToday?.totalDistanceMeters,
    updatedCp3?.cumulativeDistanceMeters,
  );

  // 3. Delete previous-day completed shift's CP2 -> recomputes return leg & dailySummary WITHOUT touching today's activeShifts
  const activeTodayBefore = await rtdb.rtdbGet(
    `activeShifts/2026-12-03/${courierALogin.user.id}`,
  );
  const delDay1Res = await callDeleteRoute(
    day1Cp2.record.id,
    courierALogin.token,
  );
  assert.equal(delDay1Res.status, 200);
  const delDay1Json = await delDay1Res.json();
  assert.equal(delDay1Json.ok, true);
  assert.equal(delDay1Json.updatedShift.checkpointCount, 1);
  assert.equal(delDay1Json.updatedShift.routeLegs.length, 3); // IN -> CP1 -> OUT

  const expectedReturnLeg = geo.computeHaversineMeters(
    day1Cp1.record.lat,
    day1Cp1.record.lng,
    -6.26152,
    106.81064,
  );
  assert.equal(
    delDay1Json.updatedShift.returnLegDistanceMeters,
    expectedReturnLeg,
  );
  assert.equal(
    delDay1Json.updatedShift.totalDistanceMeters,
    (day1Cp1.record.distanceFromPrevMeters ?? 0) + expectedReturnLeg,
  );

  const day1Summary = await rtdb.rtdbGet(
    `dailySummary/2026-12-02/${courierALogin.user.id}`,
  );
  assert.equal(day1Summary?.totalCheckpoints, 1);
  assert.equal(
    day1Summary?.totalDistanceMeters,
    delDay1Json.updatedShift.totalDistanceMeters,
  );

  const activeTodayAfter = await rtdb.rtdbGet(
    `activeShifts/2026-12-03/${courierALogin.user.id}`,
  );
  assert.equal(activeTodayAfter?.lastAddress, activeTodayBefore?.lastAddress);
  assert.equal(activeTodayAfter?.status, "working");

  // 4. Delete remaining checkpoints on today's active shift -> reverts activeShifts.lastAddress to clockInAddress
  await checkpointService.deleteCheckpointScan(
    courierALogin.user,
    cp3.record.id,
    { now: new Date("2026-12-03T10:40:00.000+07:00") },
  );
  await checkpointService.deleteCheckpointScan(
    courierALogin.user,
    cp1.record.id,
    { now: new Date("2026-12-03T10:45:00.000+07:00") },
  );

  const attAfterZeroCps = await rtdb.rtdbGet(`attendance/${day2In.record.id}`);
  assert.equal(attAfterZeroCps?.checkpointCount, 0);
  assert.equal(attAfterZeroCps?.totalDistanceMeters, 0);
  assert.equal(attAfterZeroCps?.routeLegs?.length, 1);

  const activeZeroCps = await rtdb.rtdbGet(
    `activeShifts/2026-12-03/${courierALogin.user.id}`,
  );
  assert.equal(activeZeroCps?.lastAddress, "Hub Today");
  assert.equal(activeZeroCps?.lastLat, -6.26152);
  assert.equal(activeZeroCps?.lastLng, 106.81064);

  // Verify auditLog recorded checkpoint_delete entries
  const auditLogs = await rtdb.rtdbGet("auditLog");
  const deleteAudits = Object.values(auditLogs || {}).filter(
    (a) => a?.aksi === "checkpoint_delete",
  );
  assert.ok(deleteAudits.length >= 4);
});

test("R2 legacy nested multi-shift: deleting checkpoint preserves sibling legacy nested shifts in dailySummary", async () => {
  writeFileSync(
    isolatedRtdbFile,
    JSON.stringify(rtdb.createEmptyRtdbSchema()),
    "utf8",
  );
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();

  const courierLogin = await authService.loginWithCredentials(
    "delvagestio",
    "password123",
  );
  assert.ok(courierLogin);
  const uid = courierLogin.user.id;
  const legacyDate = "2026-11-27";

  await rtdb.rtdbMultiUpdate({
    [`attendance/${legacyDate}/att-leg-a`]: {
      id: "att-leg-a",
      userId: uid,
      courierName: courierLogin.user.name,
      employeeId: courierLogin.user.employeeId,
      date: legacyDate,
      tanggal: legacyDate,
      shiftId: `shift_${legacyDate}_${uid}_leg_a`,
      clockInAt: `${legacyDate}T08:00:00.000+07:00`,
      clockInLat: -6.26152,
      clockInLng: 106.81064,
      clockInAccuracy: 10,
      clockInAddress: "Hub Pagi",
      clockInPhoto: SAMPLE_PNG,
      clockOutAt: `${legacyDate}T12:00:00.000+07:00`,
      clockOutLat: -6.26152,
      clockOutLng: 106.81064,
      clockOutAccuracy: 10,
      clockOutAddress: "Hub Pagi",
      clockOutPhoto: SAMPLE_PNG,
      slaStatus: "on_time",
      statusSla: "on_time",
      lateMinutes: 0,
      dailyRate: 150000,
      hourlyRate: 18750,
      checkpointCount: 1,
      totalDistanceMeters: 2000,
      returnLegDistanceMeters: 1000,
      returnLegMethod: "haversine",
      tipe: "clock_out",
    },
    [`attendance/${legacyDate}/att-leg-b`]: {
      id: "att-leg-b",
      userId: uid,
      courierName: courierLogin.user.name,
      employeeId: courierLogin.user.employeeId,
      date: legacyDate,
      tanggal: legacyDate,
      shiftId: `shift_${legacyDate}_${uid}_leg_b`,
      clockInAt: `${legacyDate}T13:00:00.000+07:00`,
      clockInLat: -6.26152,
      clockInLng: 106.81064,
      clockInAccuracy: 10,
      clockInAddress: "Hub Siang",
      clockInPhoto: SAMPLE_PNG,
      clockOutAt: `${legacyDate}T17:00:00.000+07:00`,
      clockOutLat: -6.26152,
      clockOutLng: 106.81064,
      clockOutAccuracy: 10,
      clockOutAddress: "Hub Siang",
      clockOutPhoto: SAMPLE_PNG,
      slaStatus: "on_time",
      statusSla: "on_time",
      lateMinutes: 0,
      dailyRate: 150000,
      hourlyRate: 18750,
      checkpointCount: 0,
      totalDistanceMeters: 0,
      returnLegDistanceMeters: 0,
      returnLegMethod: "haversine",
      tipe: "clock_out",
    },
    "checkpointLogs/cp-leg-a1": {
      id: "cp-leg-a1",
      userId: uid,
      courierName: courierLogin.user.name,
      employeeId: courierLogin.user.employeeId,
      attendanceId: "att-leg-a",
      shiftId: `shift_${legacyDate}_${uid}_leg_a`,
      sequence: 1,
      date: legacyDate,
      tanggal: legacyDate,
      waktu: `${legacyDate}T10:00:00.000+07:00`,
      lat: -6.25,
      lng: 106.815,
      accuracy: 10,
      locationLabel: "Legacy CP A1",
      photoDataUrl: SAMPLE_PNG,
      prevLat: -6.26152,
      prevLng: 106.81064,
      prevLabel: "Hub Pagi",
      distanceFromPrevMeters: 1000,
      cumulativeDistanceMeters: 1000,
      distanceMethod: "haversine",
      createdAt: `${legacyDate}T10:00:00.000+07:00`,
    },
  });

  const delRes = await checkpointService.deleteCheckpointScan(
    courierLogin.user,
    "cp-leg-a1",
    { now: new Date("2026-12-03T10:00:00.000+07:00") },
  );
  assert.equal("deletedCheckpointId" in delRes, true);
  if (!("deletedCheckpointId" in delRes)) return;
  assert.equal(delRes.updatedShift?.checkpointCount, 0);

  const summary = await rtdb.rtdbGet(`dailySummary/${legacyDate}/${uid}`);
  assert.equal(summary?.jumlahShift, 2);
  assert.equal(summary?.totalMenit, 480);
  assert.equal(summary?.totalCheckpoints, 0);
});

test("R2 mixed flat + legacy nested multi-shift: deleting checkpoint in either direction preserves sibling shift in dailySummary and updates exact attendancePath", async () => {
  writeFileSync(
    isolatedRtdbFile,
    JSON.stringify(rtdb.createEmptyRtdbSchema()),
    "utf8",
  );
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();

  const courierLogin = await authService.loginWithCredentials(
    "delvagestio",
    "password123",
  );
  assert.ok(courierLogin);
  const uid = courierLogin.user.id;

  const makeShift = (
    id,
    date,
    startHour,
    endHour,
    address,
    checkpointCount,
    totalDistanceMeters,
    returnLegDistanceMeters,
  ) => ({
    id,
    userId: uid,
    courierName: courierLogin.user.name,
    employeeId: courierLogin.user.employeeId,
    date,
    tanggal: date,
    shiftId: `shift_${date}_${uid}_${id}`,
    clockInAt: `${date}T${String(startHour).padStart(2, "0")}:00:00.000+07:00`,
    clockInLat: -6.26152,
    clockInLng: 106.81064,
    clockInAccuracy: 10,
    clockInAddress: address,
    clockInPhoto: SAMPLE_PNG,
    clockOutAt: `${date}T${String(endHour).padStart(2, "0")}:00:00.000+07:00`,
    clockOutLat: -6.26152,
    clockOutLng: 106.81064,
    clockOutAccuracy: 10,
    clockOutAddress: address,
    clockOutPhoto: SAMPLE_PNG,
    slaStatus: "on_time",
    statusSla: "on_time",
    lateMinutes: 0,
    dailyRate: 150000,
    hourlyRate: 18750,
    checkpointCount,
    totalDistanceMeters,
    returnLegDistanceMeters,
    returnLegMethod: "haversine",
    tipe: "clock_out",
  });

  const makeCheckpoint = (id, attendanceId, date, hour, label, dist) => ({
    id,
    userId: uid,
    courierName: courierLogin.user.name,
    employeeId: courierLogin.user.employeeId,
    attendanceId,
    shiftId: `shift_${date}_${uid}_${attendanceId}`,
    sequence: 1,
    date,
    tanggal: date,
    waktu: `${date}T${String(hour).padStart(2, "0")}:00:00.000+07:00`,
    lat: -6.25,
    lng: 106.815,
    accuracy: 10,
    locationLabel: label,
    photoDataUrl: SAMPLE_PNG,
    prevLat: -6.26152,
    prevLng: 106.81064,
    prevLabel: "Hub",
    distanceFromPrevMeters: dist,
    cumulativeDistanceMeters: dist,
    distanceMethod: "haversine",
    createdAt: `${date}T${String(hour).padStart(2, "0")}:00:00.000+07:00`,
  });

  // Direction A (2026-11-28): Flat shift + legacy nested sibling, delete checkpoint from FLAT shift
  const dateA = "2026-11-28";
  // Direction B (2026-11-29): Flat shift + legacy nested sibling, delete checkpoint from LEGACY NESTED shift
  const dateB = "2026-11-29";

  await rtdb.rtdbMultiUpdate({
    "attendance/att-mix-a-flat": makeShift(
      "att-mix-a-flat",
      dateA,
      8,
      12,
      "Hub Flat A",
      1,
      2000,
      1000,
    ),
    [`attendance/${dateA}/att-mix-a-nested`]: makeShift(
      "att-mix-a-nested",
      dateA,
      13,
      17,
      "Hub Nested A",
      1,
      1000,
      500,
    ),
    "checkpointLogs/cp-mix-a-flat": makeCheckpoint(
      "cp-mix-a-flat",
      "att-mix-a-flat",
      dateA,
      10,
      "Flat A CP1",
      1000,
    ),
    "checkpointLogs/cp-mix-a-nested": makeCheckpoint(
      "cp-mix-a-nested",
      "att-mix-a-nested",
      dateA,
      15,
      "Nested A CP1",
      500,
    ),

    "attendance/att-mix-b-flat": makeShift(
      "att-mix-b-flat",
      dateB,
      8,
      12,
      "Hub Flat B",
      1,
      2000,
      1000,
    ),
    [`attendance/${dateB}/att-mix-b-nested`]: makeShift(
      "att-mix-b-nested",
      dateB,
      13,
      17,
      "Hub Nested B",
      1,
      1000,
      500,
    ),
    "checkpointLogs/cp-mix-b-flat": makeCheckpoint(
      "cp-mix-b-flat",
      "att-mix-b-flat",
      dateB,
      10,
      "Flat B CP1",
      1000,
    ),
    "checkpointLogs/cp-mix-b-nested": makeCheckpoint(
      "cp-mix-b-nested",
      "att-mix-b-nested",
      dateB,
      15,
      "Nested B CP1",
      500,
    ),
  });

  // 1. Delete from FLAT shift on dateA
  const delFlatRes = await checkpointService.deleteCheckpointScan(
    courierLogin.user,
    "cp-mix-a-flat",
    { now: new Date("2026-12-03T10:00:00.000+07:00") },
  );
  assert.equal("deletedCheckpointId" in delFlatRes, true);
  if (!("deletedCheckpointId" in delFlatRes)) return;
  assert.equal(delFlatRes.updatedShift?.checkpointCount, 0);

  // Flat shift updated in-place at attendance/{id}; no duplicate node created at attendance/{date}/{id}
  const updatedFlatA = await rtdb.rtdbGet("attendance/att-mix-a-flat");
  assert.equal(updatedFlatA?.checkpointCount, 0);
  assert.equal(updatedFlatA?.totalDistanceMeters, 0);
  const duplicateNestedA = await rtdb.rtdbGet(
    `attendance/${dateA}/att-mix-a-flat`,
  );
  assert.equal(duplicateNestedA, null);

  // dailySummary aggregates BOTH flat + legacy nested sibling on dateA
  const summaryA = await rtdb.rtdbGet(`dailySummary/${dateA}/${uid}`);
  assert.equal(summaryA?.jumlahShift, 2);
  assert.equal(summaryA?.totalMenit, 480);
  assert.equal(summaryA?.totalCheckpoints, 1);
  assert.equal(summaryA?.totalDistanceMeters, 1000);
  assert.equal(summaryA?.biayaEstimasi, 300000);

  // 2. Delete from LEGACY NESTED shift on dateB
  const delNestedRes = await checkpointService.deleteCheckpointScan(
    courierLogin.user,
    "cp-mix-b-nested",
    { now: new Date("2026-12-03T10:05:00.000+07:00") },
  );
  assert.equal("deletedCheckpointId" in delNestedRes, true);
  if (!("deletedCheckpointId" in delNestedRes)) return;
  assert.equal(delNestedRes.updatedShift?.checkpointCount, 0);

  // Legacy nested shift updated in-place at attendance/{date}/{id}; no duplicate flat node created
  const updatedNestedB = await rtdb.rtdbGet(
    `attendance/${dateB}/att-mix-b-nested`,
  );
  assert.equal(updatedNestedB?.checkpointCount, 0);
  assert.equal(updatedNestedB?.totalDistanceMeters, 0);
  const duplicateFlatB = await rtdb.rtdbGet("attendance/att-mix-b-nested");
  assert.equal(duplicateFlatB, null);

  // dailySummary aggregates BOTH legacy nested + flat sibling on dateB
  const summaryB = await rtdb.rtdbGet(`dailySummary/${dateB}/${uid}`);
  assert.equal(summaryB?.jumlahShift, 2);
  assert.equal(summaryB?.totalMenit, 480);
  assert.equal(summaryB?.totalCheckpoints, 1);
  assert.equal(summaryB?.totalDistanceMeters, 2000);
  assert.equal(summaryB?.biayaEstimasi, 300000);
});
