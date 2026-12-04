import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-work-loc-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const workLocService =
  await import("../src/services/work-location-profile.service.ts");
const courierService =
  await import("../src/services/courier-settings.service.ts");
const kurirService = await import("../src/services/kurir.service.ts");
const scheduleService = await import("../src/services/schedule.service.ts");
const { createWorkLocationProfileSchema } =
  await import("../src/validators/kurir.ts");
const { ALL_AREA_WORK_LOCATION_PROFILE_ID } =
  await import("../src/types/courier-settings.ts");

const SAMPLE_PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("work-location-profile.service CRUD, built-in All Area default, RBAC, and All Area clock-in freedom", async () => {
  const { seedTestRtdb } = await import("./fixtures/seed-rtdb.mjs");
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();

  const users = Object.values(await rtdb.rtdbGet("users"));
  const owner = users.find((u) => u.role === "administrator");
  assert.ok(owner);

  // 1. Default All Area profile is always present first
  const initialList = await workLocService.listWorkLocationProfiles(owner);
  assert.equal("profiles" in initialList, true);
  assert.equal(initialList.profiles.length, 1);
  assert.equal(initialList.profiles[0].id, ALL_AREA_WORK_LOCATION_PROFILE_ID);
  assert.equal(initialList.profiles[0].name, "All Area");
  assert.equal(initialList.profiles[0].isAllArea, true);
  assert.equal(initialList.profiles[0].isDefault, true);

  // 2. Built-in All Area cannot be updated or deleted
  const updDefault = await workLocService.updateWorkLocationProfile(
    owner,
    ALL_AREA_WORK_LOCATION_PROFILE_ID,
    { name: "Hacked" },
  );
  assert.equal("error" in updDefault, true);
  assert.equal(updDefault.status, 400);

  const delDefault = await workLocService.deleteWorkLocationProfile(
    owner,
    ALL_AREA_WORK_LOCATION_PROFILE_ID,
  );
  assert.equal("error" in delDefault, true);
  assert.equal(delDefault.status, 400);

  // 3. Zod rejects non-All-Area without coordinates/radius
  const badParsed = createWorkLocationProfileSchema.safeParse({
    name: "Hub Tanpa Koordinat",
    isAllArea: false,
  });
  assert.equal(badParsed.success, false);

  // 4. Create custom geofence profile
  const created = await workLocService.createWorkLocationProfile(owner, {
    name: "Hub Kemang Raya",
    isAllArea: false,
    lat: -6.261493,
    lng: 106.8106,
    radiusMeters: 200,
    description: "Gudang Jakarta Selatan",
  });
  assert.equal("profile" in created, true);
  assert.equal(created.profile.name, "Hub Kemang Raya");
  assert.equal(created.profile.isAllArea, false);
  assert.equal(created.profile.radiusMeters, 200);

  // 5. Update custom profile
  const updated = await workLocService.updateWorkLocationProfile(
    owner,
    created.profile.id,
    { name: "Hub Kemang Utama", radiusMeters: 300 },
  );
  assert.equal("profile" in updated, true);
  assert.equal(updated.profile.name, "Hub Kemang Utama");
  assert.equal(updated.profile.radiusMeters, 300);

  // 6. Create courier -> defaults to All Area and can clock-in from anywhere
  const courierRes = await courierService.createManagedCourier(owner, {
    name: "Kurir Bebas Area",
    email: "kurir.allarea@kurir.local",
    phone: "081277770001",
    area: "Nasional",
    temporaryPassword: "TempPassword#1",
  });
  assert.equal("courier" in courierRes, true);
  assert.equal(
    courierRes.courier.settings.workLocationProfileId,
    ALL_AREA_WORK_LOCATION_PROFILE_ID,
  );
  assert.equal(courierRes.courier.settings.workLocationProfileName, "All Area");
  assert.equal(courierRes.courier.settings.workLocation, null);

  const storedCourier = await rtdb.rtdbGet(`users/${courierRes.courier.id}`);
  const courier = rtdb.normalizeUser(storedCourier, courierRes.courier.id);

  // 7. Courier cannot mutate work location profiles (403)
  const forbidden = await workLocService.createWorkLocationProfile(courier, {
    name: "Unauthorized Hub",
    isAllArea: true,
  });
  assert.equal("error" in forbidden, true);
  assert.equal(forbidden.status, 403);

  // 8. Even if courier previously had a strict checkpoint, switching to All Area allows clock-in anywhere
  await courierService.updateManagedCourierSettings(owner, courier.id, {
    workLocationProfileId: ALL_AREA_WORK_LOCATION_PROFILE_ID,
    workLocationProfileName: "All Area",
    workLocation: null,
    checkpoints: [
      {
        id: "cp-old",
        name: "Pos Lama",
        lat: -6.2,
        lng: 106.8,
        radiusMeters: 50,
        purpose: "both",
        active: true,
      },
    ],
  });

  const ciFarAway = await kurirService.performClockIn(courier, {
    photoDataUrl: SAMPLE_PHOTO,
    lat: -7.7956,
    lng: 110.3695,
    accuracy: 15,
    addressLabel: "Yogyakarta (Bebas Lokasi)",
  });
  assert.equal("record" in ciFarAway, true);
  assert.equal(ciFarAway.record.locationStatus, "unconfigured");

  // 8b. Custom isAllArea:true profile also bypasses old checkpoints on Clock-Out & schedule overview
  const customFree = await workLocService.createWorkLocationProfile(owner, {
    name: "Area Bebas Jabodetabek",
    isAllArea: true,
    description: "Custom all-area profile",
  });
  assert.equal("profile" in customFree, true);
  await courierService.updateManagedCourierSettings(owner, courier.id, {
    workLocationProfileId: customFree.profile.id,
    workLocationProfileName: customFree.profile.name,
    workLocation: null,
  });
  const mySched = await scheduleService.getMyScheduleOverview(courier);
  assert.equal("error" in mySched, false);
  assert.equal(mySched.workLocationProfileId, customFree.profile.id);
  assert.equal(mySched.workLocationIsAllArea, true);

  const coFarAway = await kurirService.performClockOut(courier, {
    photoDataUrl: SAMPLE_PHOTO,
    lat: -8.6705,
    lng: 115.2126,
    accuracy: 15,
    addressLabel: "Bali (Custom All Area)",
  });
  assert.equal("record" in coFarAway, true);
  assert.equal(coFarAway.record.clockOutLocationStatus, "unconfigured");

  await workLocService.deleteWorkLocationProfile(owner, customFree.profile.id);

  // 9. Delete custom profile
  const deleted = await workLocService.deleteWorkLocationProfile(
    owner,
    created.profile.id,
  );
  assert.equal("ok" in deleted, true);
  const afterDelete = await workLocService.listWorkLocationProfiles(owner);
  assert.equal(afterDelete.profiles.length, 1);
  assert.equal(afterDelete.profiles[0].id, ALL_AREA_WORK_LOCATION_PROFILE_ID);
});

test("static-rtdb-client parity: /api/kurir/work-location-profiles CRUD & All Area protection", async () => {
  const { handleStaticApiRequest: staticApiFetch } =
    await import("../src/lib/static-rtdb-client.ts");

  const sha256 = (t) => createHash("sha256").update(t).digest("hex");
  const nowIso = new Date().toISOString();
  const store = {
    users: {
      "usr-owner": {
        id: "usr-owner",
        username: "owner",
        name: "Owner",
        email: "owner@local.test",
        phone: "081100000001",
        role: "owner",
        employeeId: "OWN-001",
        area: "Pusat",
        statusAktif: true,
        dailyRate: 0,
        createdAt: nowIso,
      },
      "usr-kurir": {
        id: "usr-kurir",
        username: "kurir1",
        name: "Kurir Satu",
        email: "kurir1@local.test",
        phone: "081200000001",
        role: "kurir",
        employeeId: "KRR-001",
        area: "Jakarta",
        statusAktif: true,
        dailyRate: 150000,
        createdAt: nowIso,
      },
    },
    clientCredentials: {
      "usr-owner": { sha256: sha256("OwnerPass!1"), updatedAt: nowIso },
      "usr-kurir": { sha256: sha256("KurirPass!1"), updatedAt: nowIso },
    },
  };

  const getAt = (root, path) => {
    if (!path) return root;
    let cur = root;
    for (const seg of path.split("/").filter(Boolean)) {
      if (!cur || typeof cur !== "object" || !(seg in cur)) return null;
      cur = cur[seg];
    }
    return cur === undefined ? null : structuredClone(cur);
  };
  const setAt = (root, path, val) => {
    const segs = path.split("/").filter(Boolean);
    let cur = root;
    for (let i = 0; i < segs.length - 1; i += 1) {
      if (!cur[segs[i]] || typeof cur[segs[i]] !== "object") cur[segs[i]] = {};
      cur = cur[segs[i]];
    }
    const leaf = segs[segs.length - 1];
    if (val === null || val === undefined) delete cur[leaf];
    else cur[leaf] = structuredClone(val);
  };

  const origFetch = globalThis.fetch;
  const origWindow = globalThis.window;
  const storage = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
      clear: () => storage.clear(),
    },
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : String(input));
    const path = url.pathname.replace(/^\/+/, "").replace(/\.json$/, "");
    const method = (init.method || "GET").toUpperCase();
    if (method === "GET") {
      return new Response(JSON.stringify(getAt(store, path)), { status: 200 });
    }
    if (method === "PUT") {
      const body = init.body ? JSON.parse(String(init.body)) : null;
      setAt(store, path, body);
      return new Response(JSON.stringify(body), { status: 200 });
    }
    if (method === "DELETE") {
      setAt(store, path, null);
      return new Response("null", { status: 200 });
    }
    return new Response("{}", { status: 200 });
  };

  try {
    await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "owner",
      password: "OwnerPass!1",
    });

    const list1 = await staticApiFetch(
      "/api/kurir/work-location-profiles",
      "GET",
    );
    assert.equal(list1.profiles.length, 1);
    assert.equal(list1.profiles[0].id, ALL_AREA_WORK_LOCATION_PROFILE_ID);

    const created = await staticApiFetch(
      "/api/kurir/work-location-profiles",
      "POST",
      {
        name: "Hub Static Kemang",
        isAllArea: false,
        lat: -6.2615,
        lng: 106.8106,
        radiusMeters: 180,
      },
    );
    assert.equal(created.profile.name, "Hub Static Kemang");

    const updated = await staticApiFetch(
      `/api/kurir/work-location-profiles/${created.profile.id}`,
      "PATCH",
      { radiusMeters: 250 },
    );
    assert.equal(updated.profile.radiusMeters, 250);

    // Reject null coordinates on POST (must not coerce Number(null) -> 0) and invalid lat on PATCH
    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/work-location-profiles", "POST", {
          name: "Hub Null Coord",
          isAllArea: false,
          lat: null,
          lng: null,
          radiusMeters: 150,
        }),
      (err) => err && err.status === 422,
    );
    await assert.rejects(
      () =>
        staticApiFetch(
          `/api/kurir/work-location-profiles/${created.profile.id}`,
          "PATCH",
          { lat: 999 },
        ),
      (err) => err && err.status === 422,
    );

    // Custom isAllArea:true profile works in static mode schedules/my & clock-in
    const customFree = await staticApiFetch(
      "/api/kurir/work-location-profiles",
      "POST",
      {
        name: "Area Bebas Static",
        isAllArea: true,
      },
    );
    await staticApiFetch("/api/kurir/couriers/usr-kurir/settings", "PATCH", {
      workLocationProfileId: customFree.profile.id,
      workLocationProfileName: customFree.profile.name,
      workLocation: null,
      checkpoints: [
        {
          id: "cp-old-static",
          name: "Pos Lama",
          lat: -6.2,
          lng: 106.8,
          radiusMeters: 50,
          purpose: "both",
          active: true,
        },
      ],
    });

    await assert.rejects(
      () =>
        staticApiFetch(
          `/api/kurir/work-location-profiles/${ALL_AREA_WORK_LOCATION_PROFILE_ID}`,
          "DELETE",
        ),
      (err) => err && err.status === 400,
    );

    const del = await staticApiFetch(
      `/api/kurir/work-location-profiles/${created.profile.id}`,
      "DELETE",
    );
    assert.equal(del.ok, true);

    await staticApiFetch("/api/kurir/auth/logout", "POST");
    await staticApiFetch("/api/kurir/auth/login", "POST", {
      identifier: "kurir1",
      password: "KurirPass!1",
    });
    const staticMySched = await staticApiFetch(
      "/api/kurir/schedules/my",
      "GET",
    );
    assert.equal(staticMySched.workLocationProfileId, customFree.profile.id);
    assert.equal(staticMySched.workLocationIsAllArea, true);

    const staticCi = await staticApiFetch(
      "/api/kurir/attendance/clock-in",
      "POST",
      {
        photoDataUrl: SAMPLE_PHOTO,
        lat: -7.7956,
        lng: 110.3695,
        accuracy: 15,
        addressLabel: "Yogyakarta Static",
      },
    );
    assert.equal(staticCi.record.locationStatus, "unconfigured");

    await assert.rejects(
      () =>
        staticApiFetch("/api/kurir/work-location-profiles", "POST", {
          name: "Illegal Hub",
          isAllArea: true,
        }),
      (err) => err && err.status === 403,
    );
  } finally {
    globalThis.fetch = origFetch;
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
  }
});
