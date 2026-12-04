import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { root } from "../scripts/lib.mjs";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-route-inv-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const geo = await import("../src/lib/geo-distance.ts");
const authService = await import("../src/services/auth.service.ts");
const kurirService = await import("../src/services/kurir.service.ts");
const checkpointService =
  await import("../src/services/checkpoint-log.service.ts");
const { checkpointScanSchema } = await import("../src/validators/kurir.ts");
const { seedTestRtdb } = await import("./fixtures/seed-rtdb.mjs");

const SAMPLE_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("production source files contain zero auto-seeding or demo password123 fallbacks", () => {
  const firebaseSrc = readFileSync(
    resolve(root, "src/lib/firebase-rtdb.ts"),
    "utf8",
  );
  const staticSrc = readFileSync(
    resolve(root, "src/lib/static-rtdb-client.ts"),
    "utf8",
  );
  assert.equal(firebaseSrc.includes("password123"), false);
  assert.equal(firebaseSrc.includes("buildSeedRtdb"), false);
  assert.equal(staticSrc.includes("password123"), false);
  assert.equal(staticSrc.includes("ensureSeeded"), false);
});

test("formatCoordPair and normalizeAttendanceRecord safely handle undefined/null Firebase RTDB fields without throwing", () => {
  assert.equal(geo.formatCoordPair(undefined, undefined), "-");
  assert.equal(geo.formatCoordPair(null, 106.8), "-");
  assert.equal(geo.formatCoordPair(Number.NaN, 106.8), "-");
  assert.equal(
    geo.formatCoordPair(-6.26152, 106.81064, 5),
    "-6.26152, 106.81064",
  );

  const normalized = rtdb.normalizeAttendanceRecord({
    id: "att-raw-1",
    userId: "usr-delvagestio",
    date: "2026-05-01",
    clockInAt: "2026-05-01T01:00:00.000Z",
    clockInLat: -6.26152,
    clockInLng: 106.81064,
    // clockOutLat / clockOutLng sengaja dihilangkan (seperti perilaku Firebase RTDB untuk null)
  });

  assert.equal(normalized.clockOutLat, null);
  assert.equal(normalized.clockOutLng, null);
  assert.equal(normalized.clockOutAt, null);
  assert.equal(normalized.checkpointCount, 0);
  assert.equal(normalized.totalDistanceMeters, 0);
  assert.deepEqual(normalized.routeLegs, []);
});

test("calculateSegmentDistance uses OSRM road distance when available and falls back to Haversine on error", async () => {
  const from = { lat: -6.26152, lng: 106.81064 }; // Kemang/Ampera
  const to = { lat: -6.20876, lng: 106.84559 }; // Pusat (~7 km)

  const haversineExpected = geo.computeHaversineMeters(
    from.lat,
    from.lng,
    to.lat,
    to.lng,
  );
  assert.ok(haversineExpected > 5000 && haversineExpected < 10000);

  // 1. OSRM sukses -> method "road"
  const osrmResult = await geo.calculateSegmentDistance(from, to, {
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          code: "Ok",
          routes: [{ distance: 8420.6, duration: 1120.4 }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  });
  assert.equal(osrmResult.method, "road");
  assert.equal(osrmResult.distanceMeters, 8421);
  assert.equal(osrmResult.durationSeconds, 1120);

  // 2. OSRM gagal/offline -> fallback otomatis ke Haversine
  const fallbackResult = await geo.calculateSegmentDistance(from, to, {
    fetchImpl: async () => {
      throw new Error("Network offline");
    },
  });
  assert.equal(fallbackResult.method, "haversine");
  assert.equal(fallbackResult.distanceMeters, haversineExpected);
});

test("full shift distance chain: checkpoint blocked before Clock-In, chained distances across CP1 -> CP2 -> Clock-Out, and client invoice PDF/CSV data", async () => {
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

  // 1. Checkpoint sebelum Clock-In harus ditolak dengan 409
  const blockedCp = await checkpointService.createCheckpointScan(
    courierLogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.24,
      lng: 106.82,
      accuracy: 10,
      locationLabel: "Drop Point A",
    },
  );
  assert.equal("error" in blockedCp, true);
  if ("error" in blockedCp) {
    assert.equal(blockedCp.status, 409);
  }

  // 2. Clock-In di titik awal
  const clockInRes = await kurirService.performClockIn(courierLogin.user, {
    photoDataUrl: SAMPLE_PNG,
    lat: -6.26152,
    lng: 106.81064,
    accuracy: 10,
    addressLabel: "Gudang Ampera",
  });
  assert.equal("record" in clockInRes, true);
  if (!("record" in clockInRes)) return;
  assert.equal(clockInRes.record.routeLegs?.length, 1);
  assert.equal(clockInRes.record.totalDistanceMeters, 0);
  assert.equal("invoicingFee" in clockInRes.record, false);
  assert.equal("invoicingRate" in clockInRes.record, false);

  // 3. listAttendanceRecords mengembalikan serverDate + currentShift aktif
  const attList = await kurirService.listAttendanceRecords(courierLogin.user);
  assert.ok(attList.serverDate);
  assert.equal(attList.currentShift?.id, clockInRes.record.id);

  // 4. Validasi schema & Checkpoint #1 (berjarak ~2-3 km dari titik Clock-In)
  const emptyLocationParse = checkpointScanSchema.safeParse({
    photoDataUrl: SAMPLE_PNG,
    lat: -6.24152,
    lng: 106.81564,
    accuracy: 12,
    locationLabel: "   ",
  });
  assert.equal(emptyLocationParse.success, false);

  const validLocationParse = checkpointScanSchema.safeParse({
    photoDataUrl: SAMPLE_PNG,
    lat: -6.24152,
    lng: 106.81564,
    accuracy: 12,
    locationLabel: "PT Klien Satu",
  });
  assert.equal(validLocationParse.success, true);

  const cp1Res = await checkpointService.createCheckpointScan(
    courierLogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.24152,
      lng: 106.81564,
      accuracy: 12,
      locationLabel: "PT Klien Satu",
      note: "Paket dokumen diterima resepsionis",
    },
  );
  assert.equal("record" in cp1Res, true);
  if (!("record" in cp1Res)) return;
  assert.equal(cp1Res.record.sequence, 1);
  assert.equal(cp1Res.record.attendanceId, clockInRes.record.id);
  assert.ok((cp1Res.record.distanceFromPrevMeters ?? 0) > 1500);
  const cp1Dist = cp1Res.record.cumulativeDistanceMeters ?? 0;

  // 5. Checkpoint #2 (lanjutan dari CP #1)
  const cp2Res = await checkpointService.createCheckpointScan(
    courierLogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.21152,
      lng: 106.82564,
      accuracy: 12,
      locationLabel: "PT Klien Dua",
    },
  );
  assert.equal("record" in cp2Res, true);
  if (!("record" in cp2Res)) return;
  assert.equal(cp2Res.record.sequence, 2);
  assert.ok((cp2Res.record.distanceFromPrevMeters ?? 0) > 2000);
  const cp2Cum = cp2Res.record.cumulativeDistanceMeters ?? 0;
  assert.ok(cp2Cum > cp1Dist);

  // 6. Clock-Out kembali ke Gudang Ampera -> hitung segmen penutup (CP #2 -> Clock-Out)
  const clockOutRes = await kurirService.performClockOut(courierLogin.user, {
    photoDataUrl: SAMPLE_PNG,
    lat: -6.26152,
    lng: 106.81064,
    accuracy: 10,
    addressLabel: "Gudang Ampera",
  });
  assert.equal("record" in clockOutRes, true);
  if (!("record" in clockOutRes)) return;

  assert.equal(clockOutRes.record.checkpointCount, 2);
  assert.ok((clockOutRes.record.returnLegDistanceMeters ?? 0) > 4000);
  assert.equal(
    clockOutRes.record.totalDistanceMeters,
    cp2Cum + (clockOutRes.record.returnLegDistanceMeters ?? 0),
  );
  assert.equal(clockOutRes.record.routeLegs?.length, 4); // IN -> CP1 -> CP2 -> OUT

  // 7. Owner membuat Invoice Perusahaan Klien & mengekspor CSV lengkap dengan rute & jarak
  const todayYmd = clockInRes.record.date;
  const invRes = await kurirService.createInvoiceForOwner(ownerLogin.user, {
    invoiceNumber: "INV-20260501-001",
    clientName: "PT Logistik Nusantara",
    clientAddress: "Jakarta Selatan",
    startDate: todayYmd,
    endDate: todayYmd,
    courierId: "all",
    notes: "Tagihan layanan pengiriman harian",
  });
  assert.equal("invoice" in invRes, true);
  if (!("invoice" in invRes)) return;
  assert.equal(invRes.invoice.clientName, "PT Logistik Nusantara");
  assert.equal(invRes.invoice.totalShifts, 1);
  assert.equal(invRes.invoice.totalCheckpoints, 2);
  assert.equal(
    invRes.invoice.totalDistanceMeters,
    clockOutRes.record.totalDistanceMeters,
  );
  assert.ok(invRes.invoice.totalAmount > 0);

  const listInvRes = await kurirService.listInvoicesForOwner(ownerLogin.user);
  assert.equal("invoices" in listInvRes, true);
  if ("invoices" in listInvRes) {
    assert.equal(listInvRes.invoices.length, 1);
    assert.equal(listInvRes.invoices[0].invoiceNumber, "INV-20260501-001");
  }

  const csvRes = await kurirService.exportAttendanceCsvForOwner(
    ownerLogin.user,
    { startDate: todayYmd, endDate: todayYmd },
    { clientName: "PT Logistik Nusantara", invoiceNumber: "INV-20260501-001" },
  );
  assert.equal("csv" in csvRes, true);
  if ("csv" in csvRes) {
    assert.ok(
      csvRes.csv.includes("Jumlah Checkpoint,Total Jarak (km),Ringkasan Rute"),
    );
    assert.ok(csvRes.csv.includes("PT Klien Satu"));
    assert.ok(csvRes.csv.includes("PT Klien Dua"));
    assert.ok(csvRes.csv.includes("PT Logistik Nusantara"));
    assert.ok(csvRes.csv.includes("INV-20260501-001"));
  }

  // 8. Owner listCheckpointScans dengan courierId: "all" harus mengembalikan semua checkpoint (tidak kosong)
  const ownerCpAll = await checkpointService.listCheckpointScans(
    ownerLogin.user,
    { courierId: "all" },
  );
  assert.equal("records" in ownerCpAll, true);
  if ("records" in ownerCpAll) {
    assert.equal(ownerCpAll.records.length, 2);
  }

  // 9. Shift kedua di hari yang sama TIDAK boleh mewarisi checkpoint / jarak dari Shift 1
  const shift2In = await kurirService.performClockIn(courierLogin.user, {
    photoDataUrl: SAMPLE_PNG,
    lat: -6.26152,
    lng: 106.81064,
    accuracy: 10,
    addressLabel: "Gudang Shift 2",
  });
  assert.equal("record" in shift2In, true);
  if (!("record" in shift2In)) return;
  assert.notEqual(shift2In.record.shiftId, clockInRes.record.shiftId);

  const shift2Cp1 = await checkpointService.createCheckpointScan(
    courierLogin.user,
    {
      photoDataUrl: SAMPLE_PNG,
      lat: -6.25152,
      lng: 106.81264,
      accuracy: 10,
      locationLabel: "Titik Shift 2",
    },
  );
  assert.equal("record" in shift2Cp1, true);
  if (!("record" in shift2Cp1)) return;
  assert.equal(shift2Cp1.record.sequence, 1);
  assert.equal(shift2Cp1.record.attendanceId, shift2In.record.id);

  const shift2Out = await kurirService.performClockOut(courierLogin.user, {
    photoDataUrl: SAMPLE_PNG,
    lat: -6.26152,
    lng: 106.81064,
    accuracy: 10,
    addressLabel: "Gudang Shift 2",
  });
  assert.equal("record" in shift2Out, true);
  if (!("record" in shift2Out)) return;
  assert.equal(shift2Out.record.checkpointCount, 1);
  assert.equal(shift2Out.record.routeLegs?.length, 3); // IN -> CP1 -> OUT (tidak termasuk CP dari Shift 1)

  // 10. Tarif Invoicing terpisah dari Tarif Operasional dan hanya tampak untuk Owner
  await rtdb.rtdbMultiUpdate({
    [`users/${courierLogin.user.id}/dailyRate`]: 150000,
    [`users/${courierLogin.user.id}/invoicingRate`]: 185000,
  });
  const courierAttList = await kurirService.listAttendanceRecords(
    courierLogin.user,
    { startDate: todayYmd, endDate: todayYmd },
  );
  assert.equal("invoicingFee" in courierAttList.records[0], false);
  assert.equal("invoicingRate" in courierAttList.records[0], false);

  const ownerAttList = await kurirService.listAttendanceRecords(
    ownerLogin.user,
    { startDate: todayYmd, endDate: todayYmd, courierId: courierLogin.user.id },
  );
  assert.equal(ownerAttList.records[0].dailyFee, 150000);
  assert.equal(ownerAttList.records[0].invoicingFee, 185000);

  const invWithCustomRate = await kurirService.createInvoiceForOwner(
    ownerLogin.user,
    {
      invoiceNumber: "INV-RATE-185",
      clientName: "PT Tarif Invoicing",
      startDate: todayYmd,
      endDate: todayYmd,
      courierId: courierLogin.user.id,
    },
  );
  assert.equal("invoice" in invWithCustomRate, true);
  if ("invoice" in invWithCustomRate) {
    assert.equal(invWithCustomRate.invoice.totalAmount, 2 * 185000);
  }
});

test("isShiftOnWibDate and checkpointBelongsToShift handle cross-midnight shifts and same-day shift isolation", () => {
  // Shift dimulai 2026-04-20 23:30 WIB (16:30 UTC) dan Clock-Out 2026-04-21 01:30 WIB (18:30 UTC)
  const crossMidnightShift = {
    date: "2026-04-20",
    clockOutAt: "2026-04-20T18:30:00.000Z",
  };
  assert.equal(geo.isShiftOnWibDate(crossMidnightShift, "2026-04-20"), true);
  assert.equal(geo.isShiftOnWibDate(crossMidnightShift, "2026-04-21"), true);
  assert.equal(geo.isShiftOnWibDate(crossMidnightShift, "2026-04-22"), false);

  // Checkpoint dengan attendanceId eksak tidak boleh bocor ke shift lain meski shiftId sama
  const cpShift1 = {
    attendanceId: "att_shift_1",
    shiftId: "shift_same",
    date: "2026-04-20",
  };
  assert.equal(
    geo.checkpointBelongsToShift(cpShift1, {
      id: "att_shift_1",
      shiftId: "shift_same",
      date: "2026-04-20",
    }),
    true,
  );
  assert.equal(
    geo.checkpointBelongsToShift(cpShift1, {
      id: "att_shift_2",
      shiftId: "shift_same",
      date: "2026-04-20",
    }),
    false,
  );
});
