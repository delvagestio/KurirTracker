import test from "node:test";
import assert from "node:assert/strict";

const routes = await import("../src/lib/kurir-routes.ts");

test("getDefaultHomeRoute maps roles to dedicated home routes", () => {
  assert.equal(routes.getDefaultHomeRoute("kurir"), "/beranda");
  assert.equal(routes.getDefaultHomeRoute("owner"), "/dashboard");
});

test("isRouteAllowedForRole enforces courier, owner, and shared route boundaries", () => {
  // Courier-only routes
  assert.equal(routes.isRouteAllowedForRole("/beranda", "kurir"), true);
  assert.equal(routes.isRouteAllowedForRole("/clock-in/", "kurir"), true);
  assert.equal(routes.isRouteAllowedForRole("/clock-out", "kurir"), true);
  assert.equal(routes.isRouteAllowedForRole("/checkpoint", "kurir"), true);
  assert.equal(routes.isRouteAllowedForRole("/riwayat", "kurir"), true);
  assert.equal(routes.isRouteAllowedForRole("/beranda", "owner"), false);
  assert.equal(routes.isRouteAllowedForRole("/clock-in", "owner"), false);
  assert.equal(routes.isRouteAllowedForRole("/checkpoint", "owner"), false);
  assert.equal(routes.isRouteAllowedForRole("/riwayat", "owner"), false);

  // Owner-only routes
  assert.equal(routes.isRouteAllowedForRole("/dashboard", "owner"), true);
  assert.equal(routes.isRouteAllowedForRole("/kesesuaian", "owner"), true);
  assert.equal(routes.isRouteAllowedForRole("/kurir", "owner"), true);
  assert.equal(routes.isRouteAllowedForRole("/ekspor", "owner"), true);
  assert.equal(routes.isRouteAllowedForRole("/dashboard", "kurir"), false);
  assert.equal(routes.isRouteAllowedForRole("/ekspor", "kurir"), false);

  // Shared authenticated routes
  for (const shared of ["/profil", "/jadwal", "/izin"]) {
    assert.equal(routes.isRouteAllowedForRole(shared, "kurir"), true);
    assert.equal(routes.isRouteAllowedForRole(shared, "owner"), true);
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
    routes.getPageTitleForRoute("/jadwal", "owner"),
    "Jadwal Shift Mingguan",
  );
  assert.equal(
    routes.getPageTitleForRoute("/dashboard", "owner"),
    "Dashboard Owner",
  );
  assert.equal(
    routes.getPageTitleForRoute("/ekspor", "owner"),
    "Export Data & Invoicing",
  );
});
