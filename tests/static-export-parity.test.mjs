import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

const SAMPLE_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function stripNullsLikeRtdb(value) {
  if (value === null || value === undefined) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => stripNullsLikeRtdb(item));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const cleaned = stripNullsLikeRtdb(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }
  return value;
}

function getAtPath(root, path) {
  if (!path) return root;
  const segments = path.split("/").filter(Boolean);
  let cursor = root;
  for (const seg of segments) {
    if (!cursor || typeof cursor !== "object" || !(seg in cursor)) {
      return null;
    }
    cursor = cursor[seg];
  }
  return cursor === undefined ? null : structuredClone(cursor);
}

function setAtPath(root, path, value) {
  const segments = path.split("/").filter(Boolean);
  const cleaned = stripNullsLikeRtdb(value);
  if (segments.length === 0) {
    Object.keys(root).forEach((k) => delete root[k]);
    if (cleaned && typeof cleaned === "object") {
      Object.assign(root, cleaned);
    }
    return;
  }
  let cursor = root;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (!cursor[seg] || typeof cursor[seg] !== "object") {
      cursor[seg] = {};
    }
    cursor = cursor[seg];
  }
  const leaf = segments[segments.length - 1];
  if (cleaned === undefined) {
    delete cursor[leaf];
  } else {
    cursor[leaf] = cleaned;
  }
}

function patchAtPath(root, path, updates) {
  for (const [k, v] of Object.entries(updates)) {
    const full = path ? `${path}/${k}` : k;
    setAtPath(root, full, v);
  }
}

function createRtdbFetchMock(store) {
  return async (input, init = {}) => {
    const urlStr = typeof input === "string" ? input : String(input);
    const parsed = new URL(urlStr);
    const path = parsed.pathname.replace(/^\/+/, "").replace(/\.json$/, "");
    const method = (init.method || "GET").toUpperCase();

    if (method === "GET") {
      const data = getAtPath(store, path);
      return new Response(JSON.stringify(data), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (method === "PUT") {
      const body = init.body ? JSON.parse(String(init.body)) : null;
      setAtPath(store, path, body);
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (method === "PATCH") {
      const body = init.body ? JSON.parse(String(init.body)) : {};
      patchAtPath(store, path, body);
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (method === "DELETE") {
      setAtPath(store, path, null);
      return new Response("null", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 405 });
  };
}

function installBrowserShims(store) {
  const origFetch = globalThis.fetch;
  const origWindow = globalThis.window;
  const storage = new Map();
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
    clear: () => storage.clear(),
  };
  globalThis.fetch = createRtdbFetchMock(store);
  globalThis.window = { localStorage };
  return () => {
    globalThis.fetch = origFetch;
    if (origWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = origWindow;
    }
  };
}

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

test("static-rtdb-client parity: zero seeding, strict credentials, shift-linked checkpoints, distance chain, and invoicing", async () => {
  const { handleStaticApiRequest: staticApiFetch } =
    await import("../src/lib/static-rtdb-client.ts");

  const store = {};
  const restore = installBrowserShims(store);

  try {
    // 1. Empty RTDB does NOT auto-seed any users on login attempt
    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/auth/login", "POST", {
          identifier: "owner",
          password: "password123",
        }),
      (err) => err && err.status === 401,
    );
    assert.equal(store.users, undefined);

    // 2. Populate only the two real accounts (owner & delvagestio)
    const nowIso = new Date().toISOString();
    store.users = {
      "usr-owner": {
        id: "usr-owner",
        username: "owner",
        name: "Owner KurirTracker",
        email: "owner@kurirtracker.id",
        phone: "081100000001",
        role: "owner",
        employeeId: "OWN-001",
        area: "Pusat",
        statusAktif: true,
        dailyRate: 0,
        createdAt: nowIso,
      },
      "usr-delva": {
        id: "usr-delva",
        username: "delvagestio",
        name: "Delva Gestio",
        email: "delvagestio@kurirtracker.id",
        phone: "081200000002",
        role: "kurir",
        employeeId: "KRR-001",
        area: "Operasional",
        statusAktif: true,
        dailyRate: 150000,
        createdAt: nowIso,
      },
    };
    // Missing clientCredentials must NOT fall back to "password123"
    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/auth/login", "POST", {
          identifier: "delvagestio",
          password: "password123",
        }),
      (err) => err && err.status === 401,
    );

    store.clientCredentials = {
      "usr-owner": { sha256: sha256("OwnerRealPass!99"), updatedAt: nowIso },
      "usr-delva": { sha256: sha256("DelvaRealPass!99"), updatedAt: nowIso },
    };

    // 3. Login as courier delvagestio
    const courierLogin = await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "delvagestio",
      password: "DelvaRealPass!99",
    });
    assert.equal(courierLogin.user.username, "delvagestio");

    // 4. Checkpoint MUST be blocked (409) before Clock-In
    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/checkpoints", "POST", {
          locationLabel: "Titik Sebelum Clock-In",
          lat: -6.201,
          lng: 106.821,
          photoDataUrl: SAMPLE_PNG_DATA_URL,
        }),
      (err) => err && err.status === 409,
    );

    // 5. Clock-In
    const ci = await staticApiFetch("/api/kurir/attendance/clock-in", "POST", {
      lat: -6.2,
      lng: 106.82,
      accuracy: 12,
      address: "Gudang Start",
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });
    assert.ok(ci.record.id);
    assert.equal(ci.record.clockOutAt, null);
    assert.equal(ci.record.clockOutLat, null);
    assert.equal(ci.record.clockOutLng, null);

    // Verify RTDB stripped nulls yet GET /api/kurir/attendance & detail normalize them cleanly
    const attList = await staticApiFetch("/api/kurir/attendance", "GET");
    assert.ok(attList.serverDate);
    assert.equal(attList.currentShift?.id, ci.record.id);
    assert.equal(attList.currentShift?.clockOutLat, null);
    assert.equal(attList.currentShift?.clockOutLng, null);

    const detailOpen = await staticApiFetch(
      `/api/kurir/attendance/${ci.record.id}`,
      "GET",
    );
    assert.equal(detailOpen.record.id, ci.record.id);
    assert.equal(detailOpen.record.clockOutLat, null);
    assert.equal(detailOpen.record.clockOutLng, null);
    assert.equal(detailOpen.checkpoints.length, 0);

    // 6. Log 2 Checkpoints (chained distance) and reject blank locationLabel
    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/checkpoints", "POST", {
          locationLabel: "   ",
          lat: -6.21,
          lng: 106.83,
          accuracy: 15,
          photoDataUrl: SAMPLE_PNG_DATA_URL,
        }),
      (err) => err && err.status === 422,
    );

    const cp1 = await staticApiFetch("/api/kurir/checkpoints", "POST", {
      locationLabel: "PT Klien Alpha",
      lat: -6.21,
      lng: 106.83,
      accuracy: 15,
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });
    assert.equal(cp1.record.sequence, 1);
    assert.equal(cp1.record.attendanceId, ci.record.id);
    assert.equal(cp1.record.locationLabel, "PT Klien Alpha");
    assert.ok(cp1.record.distanceFromPrevMeters > 1000);
    assert.equal(
      cp1.record.cumulativeDistanceMeters,
      cp1.record.distanceFromPrevMeters,
    );

    const cp2 = await staticApiFetch("/api/kurir/checkpoints", "POST", {
      locationLabel: "PT Klien Beta",
      lat: -6.22,
      lng: 106.84,
      accuracy: 14,
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });
    assert.equal(cp2.record.sequence, 2);
    assert.equal(cp2.record.locationLabel, "PT Klien Beta");
    assert.ok(cp2.record.distanceFromPrevMeters > 1000);
    assert.equal(
      cp2.record.cumulativeDistanceMeters,
      cp1.record.distanceFromPrevMeters + cp2.record.distanceFromPrevMeters,
    );

    const cpList = await staticApiFetch("/api/kurir/checkpoints", "GET");
    assert.equal(cpList.records.length, 2);

    // 7. Clock-Out computes return leg + routeLegs
    const co = await staticApiFetch("/api/kurir/attendance/clock-out", "POST", {
      lat: -6.2,
      lng: 106.82,
      accuracy: 11,
      address: "Gudang Pulang",
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });
    assert.ok(co.record.clockOutAt);
    assert.equal(co.record.checkpointCount, 2);
    assert.equal(co.record.routeLegs?.length, 4);
    assert.deepEqual(
      co.record.routeLegs?.map((l) => l.type),
      ["clock_in", "checkpoint", "checkpoint", "clock_out"],
    );
    assert.ok(
      (co.record.totalDistanceMeters ?? 0) >
        cp2.record.cumulativeDistanceMeters,
    );

    // 8. Owner login and Client Invoice creation (sla-config & compliance endpoints removed)
    await staticApiFetch("/api/kurir/auth/logout", "POST");
    const ownerLogin = await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "owner",
      password: "OwnerRealPass!99",
    });
    assert.equal(ownerLogin.user.role, "administrator");

    await assert.rejects(
      () => staticApiFetch("/api/kurir/sla-config", "GET"),
      (err) => err.status === 404,
    );

    const today = attList.serverDate;
    const invCreated = await staticApiFetch("/api/kurir/invoices", "POST", {
      clientName: "PT Maju Bersama Statis",
      invoiceNumber: "INV-STATIC-001",
      startDate: today,
      endDate: today,
      courierId: "usr-delva",
    });
    assert.equal(invCreated.invoice.clientName, "PT Maju Bersama Statis");
    assert.equal(invCreated.invoice.totalCheckpoints, 2);
    assert.equal(
      invCreated.invoice.totalDistanceMeters,
      co.record.totalDistanceMeters,
    );

    const invList = await staticApiFetch("/api/kurir/invoices", "GET");
    assert.equal(invList.invoices.length, 1);
    assert.equal(invList.invoices[0].invoiceNumber, "INV-STATIC-001");

    // 9. GET /api/kurir/couriers must ONLY return role "kurir" (never leak owner/admin)
    const couriersRes = await staticApiFetch("/api/kurir/couriers", "GET");
    assert.equal(couriersRes.couriers.length, 1);
    assert.equal(couriersRes.couriers[0].id, "usr-delva");
    assert.equal(couriersRes.couriers[0].role, "kurir");

    // 9b. Owner sets invoicingRate: 185000 -> invoice uses 185000 while courier never sees invoicingRate
    const updatedCourier = await staticApiFetch(
      "/api/kurir/couriers/usr-delva",
      "PUT",
      { dailyRate: 150000, invoicingRate: 185000 },
    );
    assert.equal(updatedCourier.courier.invoicingRate, 185000);
    const inv185 = await staticApiFetch("/api/kurir/invoices", "POST", {
      clientName: "PT Tarif Khusus",
      invoiceNumber: "INV-STATIC-185",
      startDate: today,
      endDate: today,
      courierId: "usr-delva",
    });
    assert.equal(inv185.invoice.totalAmount, 185000);

    await staticApiFetch("/api/kurir/auth/logout", "POST");
    const courierCheck = await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "delvagestio",
      password: "DelvaRealPass!99",
    });
    assert.equal("invoicingRate" in courierCheck.user, false);
    const courierAttCheck = await staticApiFetch(
      "/api/kurir/attendance",
      "GET",
    );
    assert.equal("invoicingFee" in courierAttCheck.records[0], false);
    const weeklyDefaultSched = await staticApiFetch(
      "/api/kurir/schedules/my",
      "GET",
    );
    assert.equal(weeklyDefaultSched.mode, "week");
    assert.ok(
      weeklyDefaultSched.days.length >= 1 &&
        weeklyDefaultSched.days.length <= 7,
    );
    const monthWeeklySched = await staticApiFetch(
      "/api/kurir/schedules/my?month=2026-07",
      "GET",
    );
    assert.equal(monthWeeklySched.mode, "week");
    assert.equal(monthWeeklySched.days.length, 7);
    const monthlySched = await staticApiFetch(
      `/api/kurir/schedules/my?startDate=${today}&endDate=${today}`,
      "GET",
    );
    assert.equal(monthlySched.mode, "range");
    assert.equal(monthlySched.days.length, 1);
    await staticApiFetch("/api/kurir/auth/logout", "POST");
    await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "owner",
      password: "OwnerRealPass!99",
    });

    // 10. Compliance endpoint is removed (returns 404)
    await assert.rejects(
      () =>
        staticApiFetch(`/api/kurir/compliance/usr-delva?date=${today}`, "GET"),
      (err) => err.status === 404,
    );

    // 11. Legacy nested attendance/{YYYY-MM-DD}/{attId} lookup works without 404
    store.attendance["2026-04-01"] = {
      "att-legacy-1": {
        id: "att-legacy-1",
        userId: "usr-delva",
        clockInAt: "2026-04-01T01:00:00.000Z",
        clockInLat: -6.2,
        clockInLng: 106.82,
      },
    };
    const legacyDetail = await staticApiFetch(
      "/api/kurir/attendance/att-legacy-1",
      "GET",
    );
    assert.equal(legacyDetail.record.id, "att-legacy-1");
    assert.equal(legacyDetail.record.clockOutLat, null);
    assert.ok(legacyDetail.locationVerification);
    delete store.attendance["2026-04-01"];

    // 12. Strict validation on static Clock-In (rejects NaN coords and SVG photoDataUrl with 422)
    await staticApiFetch("/api/kurir/auth/logout", "POST");
    await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "delvagestio",
      password: "DelvaRealPass!99",
    });
    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/attendance/clock-in", "POST", {
          lat: "not-a-number",
          lng: 106.82,
          photoDataUrl: SAMPLE_PNG_DATA_URL,
        }),
      (err) => err && err.status === 422,
    );
    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/attendance/clock-in", "POST", {
          lat: -6.2,
          lng: 106.82,
          photoDataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
        }),
      (err) => err && err.status === 422,
    );

    // 13. Same-day 2nd shift must NOT inherit Shift 1 checkpoints
    const ci2 = await staticApiFetch("/api/kurir/attendance/clock-in", "POST", {
      lat: -6.2,
      lng: 106.82,
      accuracy: 10,
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });
    assert.notEqual(ci2.record.shiftId, ci.record.shiftId);
    const co2 = await staticApiFetch(
      "/api/kurir/attendance/clock-out",
      "POST",
      {
        lat: -6.205,
        lng: 106.825,
        accuracy: 10,
        photoDataUrl: SAMPLE_PNG_DATA_URL,
      },
    );
    assert.equal(co2.record.checkpointCount, 0);
    assert.equal(co2.record.routeLegs?.length, 2); // IN -> OUT only

    // 14. R2 parity: DELETE /api/kurir/checkpoints/:id (owner 403, missing 404, courier deletes from completed shift & re-chains)
    await staticApiFetch("/api/kurir/auth/logout", "POST");
    await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "owner",
      password: "OwnerRealPass!99",
    });
    await assert.rejects(
      () => staticApiFetch(`/api/kurir/checkpoints/${cp1.record.id}`, "DELETE"),
      (err) => err && err.status === 403,
    );

    await staticApiFetch("/api/kurir/auth/logout", "POST");
    await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "delvagestio",
      password: "DelvaRealPass!99",
    });
    await assert.rejects(
      () => staticApiFetch("/api/kurir/checkpoints/chk_missing_999", "DELETE"),
      (err) => err && err.status === 404,
    );
    const delCpRes = await staticApiFetch(
      `/api/kurir/checkpoints/${cp1.record.id}`,
      "DELETE",
    );
    assert.equal(delCpRes.ok, true);
    assert.equal(delCpRes.deletedCheckpointId, cp1.record.id);
    assert.equal(delCpRes.updatedShift?.checkpointCount, 1);
    assert.equal(delCpRes.updatedShift?.routeLegs?.length, 3); // IN -> CP2 (re-indexed #1) -> OUT
    assert.equal(store.checkpointLogs[cp1.record.id], undefined);
    assert.equal(store.checkpointLogs[cp2.record.id].sequence, 1);

    // 15. R1 parity: prior-day unclosed shift does NOT block new-day Clock-In and is NOT auto clocked-out
    const { getWibDaysAgoYmd } = await import("../src/lib/geo-distance.ts");
    const yesterday = getWibDaysAgoYmd(1);
    const staleAttId = "att-yesterday-unclosed";
    store.attendance = {
      [staleAttId]: {
        id: staleAttId,
        userId: "usr-delva",
        courierName: "Delva Gestio",
        employeeId: "KRR-001",
        date: yesterday,
        tanggal: yesterday,
        clockInAt: `${yesterday}T08:00:00+07:00`,
        clockInLat: -6.2,
        clockInLng: 106.82,
        clockInAddress: "Gudang Kemarin",
        clockOutAt: null,
        tipe: "clock_in",
      },
    };
    store.activeShifts = {
      [yesterday]: {
        "usr-delva": {
          shiftId: `shift_${yesterday}_usr-delva`,
          userId: "usr-delva",
          status: "working",
          recordId: staleAttId,
          date: yesterday,
          clockInAt: `${yesterday}T08:00:00+07:00`,
          clockOutAt: null,
        },
      },
    };

    const attAfterMidnight = await staticApiFetch(
      "/api/kurir/attendance",
      "GET",
    );
    assert.equal(attAfterMidnight.currentShift, null);
    const staleInList = attAfterMidnight.records.find(
      (r) => r.id === staleAttId,
    );
    assert.ok(staleInList);
    assert.equal(staleInList.clockOutAt, null);
    assert.equal(staleInList.status, "Tanpa Clock-Out");

    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/checkpoints", "POST", {
          locationLabel: "Should Fail",
          lat: -6.21,
          lng: 106.83,
          photoDataUrl: SAMPLE_PNG_DATA_URL,
        }),
      (err) => err && err.status === 409,
    );
    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/attendance/clock-out", "POST", {
          lat: -6.2,
          lng: 106.82,
          photoDataUrl: SAMPLE_PNG_DATA_URL,
        }),
      (err) => err && err.status === 409,
    );

    await staticApiFetch("/api/kurir/auth/logout", "POST");
    await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "owner",
      password: "OwnerRealPass!99",
    });
    const couriersAfterMidnight = await staticApiFetch(
      "/api/kurir/couriers",
      "GET",
    );
    assert.equal(couriersAfterMidnight.couriers[0].activeShift, null);

    await staticApiFetch("/api/kurir/auth/logout", "POST");
    await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "delvagestio",
      password: "DelvaRealPass!99",
    });
    const newDayIn = await staticApiFetch(
      "/api/kurir/attendance/clock-in",
      "POST",
      {
        lat: -6.2,
        lng: 106.82,
        accuracy: 10,
        addressLabel: "Gudang Hari Baru",
        photoDataUrl: SAMPLE_PNG_DATA_URL,
      },
    );
    assert.equal(newDayIn.record.date, attAfterMidnight.serverDate);
    assert.equal(store.attendance[staleAttId].clockOutAt ?? null, null);
  } finally {
    restore();
  }
});

test("static-rtdb-client generates collision-free attId, shiftId, and checkpoint IDs even within the same millisecond", async () => {
  const { handleStaticApiRequest: staticApiFetch } =
    await import("../src/lib/static-rtdb-client.ts");

  const nowIso = new Date().toISOString();
  const store = {
    users: {
      "usr-delva": {
        id: "usr-delva",
        username: "delvagestio",
        name: "Delva Gestio",
        email: "delvagestio@kurirtracker.id",
        phone: "081200000002",
        role: "kurir",
        employeeId: "KRR-001",
        area: "Operasional",
        statusAktif: true,
        dailyRate: 150000,
        createdAt: nowIso,
      },
    },
    clientCredentials: {
      "usr-delva": { sha256: sha256("DelvaRealPass!99"), updatedAt: nowIso },
    },
  };
  const restore = installBrowserShims(store);
  const origDateNow = Date.now;
  Date.now = () => 1764730000000;

  try {
    await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "delvagestio",
      password: "DelvaRealPass!99",
    });

    const ci1 = await staticApiFetch("/api/kurir/attendance/clock-in", "POST", {
      lat: -6.2,
      lng: 106.82,
      accuracy: 10,
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });
    const cp1 = await staticApiFetch("/api/kurir/checkpoints", "POST", {
      locationLabel: "CP SameMs 1",
      lat: -6.205,
      lng: 106.825,
      accuracy: 10,
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });
    const cp2 = await staticApiFetch("/api/kurir/checkpoints", "POST", {
      locationLabel: "CP SameMs 2",
      lat: -6.208,
      lng: 106.828,
      accuracy: 10,
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });
    await staticApiFetch("/api/kurir/attendance/clock-out", "POST", {
      lat: -6.2,
      lng: 106.82,
      accuracy: 10,
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });

    const ci2 = await staticApiFetch("/api/kurir/attendance/clock-in", "POST", {
      lat: -6.2,
      lng: 106.82,
      accuracy: 10,
      photoDataUrl: SAMPLE_PNG_DATA_URL,
    });

    assert.notEqual(ci1.record.id, ci2.record.id);
    assert.notEqual(ci1.record.shiftId, ci2.record.shiftId);
    assert.notEqual(cp1.record.id, cp2.record.id);
  } finally {
    Date.now = origDateNow;
    restore();
  }
});
