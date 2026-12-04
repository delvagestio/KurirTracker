import test from "node:test";
import assert from "node:assert/strict";

const routes = await import("../src/lib/kurir-routes.ts");

test("getDefaultHomeRoute maps roles to dedicated home routes", () => {
  assert.equal(routes.getDefaultHomeRoute("kurir"), "/beranda");
  assert.equal(routes.getDefaultHomeRoute("administrator"), "/dashboard");
});

test("isRouteAllowedForRole enforces courier, owner, and shared route boundaries", () => {
  // Courier-only routes
  assert.equal(routes.isRouteAllowedForRole("/beranda", "kurir"), true);
  assert.equal(routes.isRouteAllowedForRole("/clock-in/", "kurir"), true);
  assert.equal(routes.isRouteAllowedForRole("/clock-out", "kurir"), true);
  assert.equal(routes.isRouteAllowedForRole("/checkpoint", "kurir"), true);
  assert.equal(routes.isRouteAllowedForRole("/riwayat", "kurir"), true);
  assert.equal(
    routes.isRouteAllowedForRole("/beranda", "administrator"),
    false,
  );
  assert.equal(
    routes.isRouteAllowedForRole("/clock-in", "administrator"),
    false,
  );
  assert.equal(
    routes.isRouteAllowedForRole("/checkpoint", "administrator"),
    false,
  );
  assert.equal(
    routes.isRouteAllowedForRole("/riwayat", "administrator"),
    false,
  );

  // Owner-only routes
  assert.equal(
    routes.isRouteAllowedForRole("/dashboard", "administrator"),
    true,
  );
  assert.equal(
    routes.isRouteAllowedForRole("/kesesuaian", "administrator"),
    false,
  );
  assert.equal(routes.isRouteAllowedForRole("/kurir", "administrator"), true);
  assert.equal(routes.isRouteAllowedForRole("/ekspor", "administrator"), true);
  assert.equal(routes.isRouteAllowedForRole("/rute", "administrator"), true);
  assert.equal(routes.isRouteAllowedForRole("/dashboard", "kurir"), false);
  assert.equal(routes.isRouteAllowedForRole("/ekspor", "kurir"), false);
  assert.equal(routes.isRouteAllowedForRole("/rute", "kurir"), false);

  // Shared authenticated routes
  for (const shared of ["/profil", "/jadwal", "/timeoff"]) {
    assert.equal(routes.isRouteAllowedForRole(shared, "kurir"), true);
    assert.equal(routes.isRouteAllowedForRole(shared, "administrator"), true);
  }
});

test("getPageTitleForRoute returns localized titles for each route and role", () => {
  assert.equal(routes.getPageTitleForRoute("/beranda", "kurir"), "Beranda");
  assert.equal(
    routes.getPageTitleForRoute("/clock-in", "kurir"),
    "Clock-In Kurir",
  );
  assert.equal(
    routes.getPageTitleForRoute("/clock-out", "kurir"),
    "Clock-Out Kurir",
  );
  assert.equal(
    routes.getPageTitleForRoute("/checkpoint", "kurir"),
    "Scan Checkpoint",
  );
  assert.equal(
    routes.getPageTitleForRoute("/riwayat", "kurir"),
    "Riwayat Absensi",
  );
  assert.equal(routes.getPageTitleForRoute("/profil", "kurir"), "Profil Akun");
  assert.equal(routes.getPageTitleForRoute("/jadwal", "kurir"), "Jadwal Saya");
  assert.equal(
    routes.getPageTitleForRoute("/jadwal", "administrator"),
    "Jadwal Shift Mingguan",
  );
  assert.equal(
    routes.getPageTitleForRoute("/dashboard", "administrator"),
    "Dashboard Administrator",
  );
  assert.equal(
    routes.getPageTitleForRoute("/ekspor", "administrator"),
    "Export Data & Invoicing",
  );
});
