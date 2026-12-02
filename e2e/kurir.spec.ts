import { test, expect } from "@playwright/test";

test.describe("KurirTracker PRD v2 E2E (Firebase RTDB Local Store)", () => {
  test("invalid credentials return 401 and display accessible alert", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId("login-submit-btn")).toBeVisible();

    await page.fill("#login-identifier", "owner@kurirtrack.id");
    await page.fill("#login-password", "salah-banget");

    const loginResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/auth/login") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("login-submit-btn").click();
    const loginRes = await loginResponsePromise;
    expect(loginRes.status()).toBe(401);

    const alert = page.getByTestId("login-error");
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute("role", "alert");
  });

  test("courier mobile flow (390x844, reducedMotion): demo login, RBAC 403 check, GPS + SVG clock-in & clock-out, and logout", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      permissions: ["geolocation"],
      geolocation: { latitude: -6.26152, longitude: 106.81064, accuracy: 12 },
    });

    // Force camera fallback mode deterministically so SVG verification card is tested
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: async () => {
            throw new DOMException("Permission denied", "NotAllowedError");
          },
        },
      });
    });

    const page = await context.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);

    // Login as Kurir (KTR-2048 - Budi Santoso)
    await expect(page.getByTestId("forgot-password-btn")).toBeVisible();
    await expect(page.getByTestId("create-account-btn")).toBeVisible();
    await page.fill("#login-identifier", "KTR-2048");
    await page.fill("#login-password", "password123");
    await page.getByTestId("login-submit-btn").click();

    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.getByText("Budi Santoso")).toBeVisible();
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Belum Clock-In",
    );
    await expect(page.getByTestId("beranda-attendance-card")).toBeVisible();
    await expect(page.getByTestId("beranda-start-time")).toContainText("-");
    await expect(page.getByTestId("beranda-end-time")).toContainText("-");

    // Mobile bottom navigation has exactly 3 items: Beranda, Clock-In, Profil
    const mobileNavLinks = page
      .getByRole("navigation", { name: "Navigasi Bawah" })
      .getByRole("link");
    await expect(mobileNavLinks).toHaveCount(3);
    await expect(mobileNavLinks.nth(0)).toContainText("Beranda");
    await expect(mobileNavLinks.nth(0)).toHaveAttribute("href", "/beranda");
    await expect(mobileNavLinks.nth(1)).toContainText("Clock-In");
    await expect(mobileNavLinks.nth(1)).toHaveAttribute("href", "/clock-in");
    await expect(mobileNavLinks.nth(2)).toContainText("Profil");
    await expect(mobileNavLinks.nth(2)).toHaveAttribute("href", "/profil");

    // Verify HttpOnly session cookie is set and inaccessible to document.cookie
    const cookies = await context.cookies();
    const sessionCookie = cookies.find((c) => c.name === "kurirtrack_token");
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie?.httpOnly).toBe(true);
    const clientCookieStr = await page.evaluate(() => document.cookie);
    expect(clientCookieStr).not.toContain("kurirtrack_token");

    // Verify RBAC enforcement: courier receives 403 on owner-only endpoints
    const rbacStatuses = await page.evaluate(async () => {
      const couriersRes = await fetch("/api/kurir/couriers", {
        credentials: "include",
      });
      const slaPatchRes = await fetch("/api/kurir/sla-config", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dailyRate: 999999 }),
      });
      const csvRes = await fetch("/api/kurir/export/csv", {
        credentials: "include",
      });
      return {
        couriers: couriersRes.status,
        slaPatch: slaPatchRes.status,
        csv: csvRes.status,
      };
    });
    expect(rbacStatuses).toEqual({ couriers: 403, slaPatch: 403, csv: 403 });

    // Step 1: Verify geo-tagging blocks selfie & submit when outside work placement area
    await context.setGeolocation({
      latitude: -6.2,
      longitude: 106.8,
      accuracy: 12,
    });
    await page.getByTestId("start-clock-in-btn").click();
    await expect(page).toHaveURL(/\/clock-in$/);
    await expect(page.getByTestId("gps-status-section")).toHaveAttribute(
      "data-gps-status",
      "ready",
    );
    await expect(page.getByTestId("gps-status-section")).toHaveAttribute(
      "data-location-status",
      "outside_radius",
    );
    await expect(
      page.getByTestId("clock-location-verification"),
    ).toContainText("Di luar area penempatan");
    await expect(page.getByTestId("selfie-locked-card")).toBeVisible();
    await expect(page.getByTestId("capture-selfie-btn")).toHaveCount(0);
    await expect(page.getByTestId("submit-attendance-btn")).toBeDisabled();

    // Move inside Hub Ampera placement radius and refresh GPS -> unlocks selfie capture
    await context.setGeolocation({
      latitude: -6.26152,
      longitude: 106.81064,
      accuracy: 12,
    });
    await page.getByTestId("refresh-gps-btn").click();
    await expect(page.getByTestId("gps-status-section")).toHaveAttribute(
      "data-location-status",
      "valid",
    );
    await expect(
      page.getByTestId("clock-location-verification"),
    ).toContainText("Di dalam area penempatan");
    await expect(page.getByTestId("capture-selfie-btn")).toBeVisible();

    // Submit remains gated until photo/SVG card is captured
    await expect(page.getByTestId("submit-attendance-btn")).toBeDisabled();
    await page.fill("#attendance-note", "Siap bertugas di Hub Ampera");
    await page.getByTestId("capture-selfie-btn").click();
    await expect(page.getByTestId("submit-attendance-btn")).toBeEnabled();

    const clockInResPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/attendance/clock-in") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("submit-attendance-btn").click();
    expect((await clockInResPromise).status()).toBe(201);

    // Home status updates in real time to "Sedang Bertugas" and middle nav switches to Clock-Out
    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Sedang Bertugas",
    );
    await expect(page.getByTestId("beranda-start-time")).toContainText("WIB");
    await expect(page.getByTestId("beranda-end-time")).toContainText("-");
    await expect(page.getByTestId("start-clock-in-btn")).toBeDisabled();
    await expect(page.getByTestId("start-clock-out-btn")).toBeEnabled();
    await expect(page.getByTestId("mobile-nav-clock")).toContainText(
      "Clock-Out",
    );
    await expect(page.getByTestId("mobile-nav-clock")).toHaveAttribute(
      "href",
      "/clock-out",
    );

    // Perform Clock-Out with valid geo-tagging + SVG fallback
    await page.getByTestId("mobile-nav-clock").click();
    await expect(page).toHaveURL(/\/clock-out$/);
    await expect(page.getByTestId("gps-status-section")).toHaveAttribute(
      "data-gps-status",
      "ready",
    );
    await expect(page.getByTestId("gps-status-section")).toHaveAttribute(
      "data-location-status",
      "valid",
    );
    await page.fill("#attendance-note", "Selesai antar paket");
    await page.getByTestId("capture-selfie-btn").click();

    const clockOutResPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/attendance/clock-out") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("submit-attendance-btn").click();
    expect((await clockOutResPromise).status()).toBe(200);

    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Shift Hari Ini Selesai",
    );
    await expect(page.getByTestId("beranda-start-time")).toContainText("WIB");
    await expect(page.getByTestId("beranda-end-time")).toContainText("WIB");
    await expect(page.getByTestId("mobile-nav-clock")).toContainText(
      "Clock-In",
    );
    await expect(page.getByTestId("mobile-nav-clock")).toHaveAttribute(
      "href",
      "/clock-in",
    );

    // Open Profile and Logout -> clears HttpOnly cookie & RTDB session
    await page.getByRole("link", { name: "Buka Profil" }).click();
    await expect(page).toHaveURL(/\/profil$/);
    await expect(page.getByText("KTR-2048")).toBeVisible();
    await expect(page.getByText("Koneksi Penyimpanan & Sesi")).toHaveCount(0);
    await page.getByTestId("logout-btn").click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId("login-submit-btn")).toBeVisible();
    const meAfterLogout = await page.evaluate(async () => {
      const res = await fetch("/api/kurir/auth/me", { credentials: "include" });
      return res.status;
    });
    expect(meAfterLogout).toBe(401);

    // Verify no horizontal overflow on 390px mobile viewport
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);

    await context.close();
  });

  test("owner desktop flow: dashboard SLA metrics, 6-point map cluster, filter, SLA config update, CSV export, and logout", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);

    // Login as Owner
    await page.fill("#login-identifier", "owner@kurirtrack.id");
    await page.fill("#login-password", "password123");
    await page.getByTestId("login-submit-btn").click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByRole("heading", { name: "Dashboard Owner" }),
    ).toBeVisible();
    await expect(page.getByText("SLA Compliance")).toBeVisible();

    // Check vector map cluster has <= 6 pins
    const mapCard = page.getByTestId("map-cluster-card");
    await expect(mapCard).toBeVisible();
    const pinCount = await page.getByTestId("map-cluster-pin").count();
    expect(pinCount).toBeGreaterThan(0);
    expect(pinCount).toBeLessThanOrEqual(6);

    // Switch period filter to "Semua"
    await page.getByRole("button", { name: "Semua", exact: true }).click();
    await expect(page.getByText("Semua Periode Tercatat")).toBeVisible();
    const allPinCount = await page.getByTestId("map-cluster-pin").count();
    expect(allPinCount).toBeLessThanOrEqual(6);

    // Update SLA Config via Owner form (PATCH /api/kurir/sla-config)
    await expect(page.getByTestId("sla-config-section")).toBeVisible();
    await page.fill("#sla-tolerance", "20");
    await page.fill("#sla-daily-rate", "165000");

    const slaUpdatePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/sla-config") &&
        res.request().method() === "PATCH",
    );
    await page.getByTestId("save-sla-btn").click();
    expect((await slaUpdatePromise).status()).toBe(200);
    await expect(page.getByTestId("sla-save-success")).toBeVisible();

    // Navigate to Export & Invoicing view and verify CSV export endpoint
    await page
      .getByRole("navigation", { name: "Navigasi Owner" })
      .getByRole("link", { name: /Export & Invoicing/i })
      .click();
    await expect(page).toHaveURL(/\/ekspor$/);
    await expect(
      page
        .getByRole("main")
        .getByRole("heading", { name: "Export Data & Invoicing" }),
    ).toBeVisible();
    await expect(page.getByTestId("export-csv-btn")).toBeVisible();
    await expect(page.getByTestId("print-pdf-btn")).toBeVisible();

    const csvPayload = await page.evaluate(async () => {
      const res = await fetch("/api/kurir/export/csv", {
        credentials: "include",
      });
      return {
        status: res.status,
        contentType: res.headers.get("content-type"),
        body: await res.text(),
      };
    });
    expect(csvPayload.status).toBe(200);
    expect(csvPayload.contentType).toContain("text/csv");
    expect(csvPayload.body).toContain("Tanggal,ID Kurir,Nama Kurir");
    expect(csvPayload.body).toContain("KTR-2048");

    // Logout via Profile tab
    await page
      .getByRole("navigation", { name: "Navigasi Owner" })
      .getByRole("link", { name: "Profil" })
      .click();
    await expect(page).toHaveURL(/\/profil$/);
    await expect(page.getByText("Koneksi Penyimpanan & Sesi")).toHaveCount(0);
    await page.getByTestId("logout-btn").click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId("login-submit-btn")).toBeVisible();

    const meAfterLogout = await page.evaluate(async () => {
      const res = await fetch("/api/kurir/auth/me", { credentials: "include" });
      return res.status;
    });
    expect(meAfterLogout).toBe(401);

    await context.close();
  });
});
