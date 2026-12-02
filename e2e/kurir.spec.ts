import { test, expect } from "@playwright/test";

test.describe.serial("KurirTracker PRD v2 E2E (Firebase RTDB Local Store)", () => {
  let e2eCourierEmployeeId = "";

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

  test("courier mobile flow (390x844, reducedMotion): login, RBAC 403 check, GPS + SVG clock-in & clock-out, and logout", async ({
    browser,
    request,
    baseURL,
  }) => {
    const origin = new URL(baseURL || "http://127.0.0.1:3000").origin;
    const ownerLoginRes = await request.post("/api/kurir/auth/login", {
      headers: { Origin: origin },
      data: {
        identifier: "owner@kurirtrack.id",
        password: "password123",
      },
    });
    expect(ownerLoginRes.status()).toBe(200);

    const createCourierRes = await request.post("/api/kurir/couriers", {
      headers: { Origin: origin },
      data: {
        name: "Budi Santoso",
        email: "budi.e2e@kurirtrack.id",
        phone: "081234567890",
        area: "Jakarta Selatan (Hub Ampera)",
        vehicle: "Motor - B 4821 SXT",
        dailyRate: 150000,
        temporaryPassword: "password123",
        workLocation: {
          name: "Hub Ampera",
          lat: -6.26152,
          lng: 106.81064,
          radiusMeters: 200,
        },
        checkpoints: [
          {
            name: "Hub Ampera",
            lat: -6.26152,
            lng: 106.81064,
            radiusMeters: 200,
            purpose: "both",
            active: true,
          },
        ],
      },
    });

    if (createCourierRes.status() === 201) {
      const createdJson = (await createCourierRes.json()) as {
        courier: { employeeId: string };
      };
      e2eCourierEmployeeId = createdJson.courier.employeeId;
    } else {
      expect(createCourierRes.status()).toBe(409);
      const listRes = await request.get("/api/kurir/couriers");
      expect(listRes.status()).toBe(200);
      const listJson = (await listRes.json()) as {
        couriers: Array<{ email: string; employeeId: string }>;
      };
      const existing = listJson.couriers.find(
        (c) => c.email === "budi.e2e@kurirtrack.id",
      );
      expect(existing).toBeTruthy();
      e2eCourierEmployeeId = existing!.employeeId;
    }

    await request.post("/api/kurir/auth/logout", {
      headers: { Origin: origin },
    });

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

    // Login as Kurir (created via Owner API - Budi Santoso) using email; verify clean UI + Tab order
    await expect(page.getByTestId("forgot-password-btn")).toBeVisible();
    await expect(page.getByTestId("create-account-btn")).toBeVisible();
    await expect(page.getByTestId("identity-kind-badge")).toHaveCount(0);
    await page.fill("#login-identifier", "budi.e2e@kurirtrack.id");
    await page.locator("#login-identifier").press("Tab");
    await expect(page.locator("#login-password")).toBeFocused();
    await page.fill("#login-password", "password123");
    await page.getByTestId("login-submit-btn").click();

    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.getByTestId("profile-completeness-banner")).toHaveCount(
      0,
    );
    await expect(page.getByText("Budi Santoso")).toBeVisible();
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Belum Clock-In",
    );
    await expect(page.getByTestId("beranda-attendance-card")).toBeVisible();
    await expect(page.getByTestId("beranda-start-time")).toContainText("-");
    await expect(page.getByTestId("beranda-end-time")).toContainText("-");

    // Courier UI is clean: no multi-tab bottom nav, only floating Checkpoint dock
    await expect(
      page.getByRole("navigation", { name: "Navigasi Bawah" }),
    ).toHaveCount(0);
    await expect(page.getByTestId("floating-checkpoint-btn")).toBeVisible();
    await expect(page.getByTestId("floating-checkpoint-btn")).toContainText(
      "Checkpoint",
    );
    await expect(page.getByText("Ringkasan Performa")).toHaveCount(0);
    await expect(page.getByTestId("see-all-attendance-btn")).toBeVisible();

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

    const samplePngBuffer = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );

    // Submit remains gated until photo is captured via native camera input
    await expect(page.getByTestId("submit-attendance-btn")).toBeDisabled();
    await page.fill("#attendance-note", "Siap bertugas di Hub Ampera");
    await page.getByTestId("camera-file-input").setInputFiles({
      name: "clockin.png",
      mimeType: "image/png",
      buffer: samplePngBuffer,
    });
    await expect(page.getByTestId("submit-attendance-btn")).toBeEnabled();

    const clockInResPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/attendance/clock-in") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("submit-attendance-btn").click();
    expect((await clockInResPromise).status()).toBe(201);

    // Home status updates in real time to "Sedang Bertugas" and Clock-Out button unlocks
    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Sedang Bertugas",
    );
    await expect(page.getByTestId("beranda-start-time")).toContainText("WIB");
    await expect(page.getByTestId("beranda-end-time")).toContainText("-");
    await expect(page.getByTestId("start-clock-in-btn")).toBeDisabled();
    await expect(page.getByTestId("start-clock-out-btn")).toBeEnabled();

    // Perform Clock-Out with valid geo-tagging + SVG fallback
    await page.getByTestId("start-clock-out-btn").click();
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
    await page.getByTestId("camera-file-input").setInputFiles({
      name: "clockout.png",
      mimeType: "image/png",
      buffer: samplePngBuffer,
    });
    await expect(page.getByTestId("submit-attendance-btn")).toBeEnabled();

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

    // Open Scan Checkpoint via floating dock -> free geo-tagging works outside Hub radius
    await context.setGeolocation({
      latitude: -6.195,
      longitude: 106.823,
      accuracy: 10,
    });
    await page.getByTestId("floating-checkpoint-btn").click();
    await expect(page).toHaveURL(/\/checkpoint$/);
    await expect(page.getByTestId("checkpoint-gps-section")).toHaveAttribute(
      "data-gps-status",
      "ready",
    );
    await page.fill("#checkpoint-label", "Drop Point Thamrin");
    await page.fill("#checkpoint-note", "Paket tiba di titik transit");
    await page.getByTestId("capture-checkpoint-btn").click();
    const checkpointPostPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/checkpoints") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("submit-checkpoint-btn").click();
    expect((await checkpointPostPromise).status()).toBe(201);
    await expect(page.getByTestId("checkpoint-save-success")).toBeVisible();
    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/beranda$/);

    // Open full Attendance History via "Lihat Semua" and return via Back button
    await page.getByTestId("see-all-attendance-btn").click();
    await expect(page).toHaveURL(/\/riwayat$/);
    await expect(page.getByTestId("courier-history-view")).toBeVisible();
    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/beranda$/);

    // Verify Phase 1 Quick Menu buttons ("Overtime" & "Income" show "Fitur belum tersedia", "Time Off" & "Jadwal" present)
    await expect(page.getByTestId("quick-menu-jadwal")).toBeVisible();
    await expect(page.getByTestId("quick-menu-timeoff")).toBeVisible();
    await expect(page.getByTestId("quick-menu-overtime")).toBeVisible();
    await expect(page.getByTestId("quick-menu-income")).toBeVisible();
    await page.getByTestId("quick-menu-overtime").click();
    await expect(page.getByTestId("feature-unavailable-notice")).toContainText(
      "Fitur belum tersedia",
    );

    // Open Profile via Header Avatar, upload profile photo, verify Back button, and Logout
    await page.getByTestId("beranda-profile-btn").click();
    await expect(page).toHaveURL(/\/profil$/);
    await expect(page.getByTestId("page-back-btn")).toBeVisible();
    await expect(page.getByTestId("profile-completeness-banner")).toBeVisible();
    await expect(page.getByTestId("profile-employee-id")).toHaveText(
      e2eCourierEmployeeId,
    );
    await expect(page.getByText("Koneksi Penyimpanan & Sesi")).toHaveCount(0);

    const avatarPatchPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/profile") &&
        res.request().method() === "PATCH",
    );
    await page.getByTestId("avatar-file-input").setInputFiles({
      name: "courier-avatar.png",
      mimeType: "image/png",
      buffer: samplePngBuffer,
    });
    expect((await avatarPatchPromise).status()).toBe(200);
    await expect(page.getByTestId("profile-avatar-img")).toHaveAttribute(
      "src",
      /^data:image\/(jpeg|png);base64,/,
    );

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
      page.getByRole("heading", { name: "Dashboard Administrator" }),
    ).toBeVisible();
    await expect(page.getByText("SLA Compliance")).toBeVisible();
    // Verify uploaded courier profile photo renders on Owner Dashboard (not SVG initials)
    await expect(
      page.locator('img[alt="Budi Santoso"]').first(),
    ).toHaveAttribute("src", /^data:image\/(jpeg|png);base64,/);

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
    expect(csvPayload.body).toContain(e2eCourierEmployeeId);

    // Navigate to Kurir management & create a Shift Profile in RTDB
    await page
      .getByRole("navigation", { name: "Navigasi Owner" })
      .getByRole("link", { name: "Kurir" })
      .click();
    await expect(page).toHaveURL(/\/kurir$/);
    await expect(page.getByText("Budi Santoso")).toBeVisible();

    await page.getByTestId("owner-tab-shift-profiles").click();
    await page.getByTestId("create-shift-profile-btn").click();
    await expect(page.getByTestId("shift-profile-form")).toBeVisible();
    await page.fill("#sp-name", "Shift Tendean");
    await page.fill("#sp-start", "09:00");
    await page.fill("#sp-end", "18:00");
    await page.fill("#sp-loc-name", "Hub Tendean");

    const createSpPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/shift-profiles") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("save-shift-profile-btn").click();
    expect((await createSpPromise).status()).toBe(201);
    await expect(
      page.getByRole("heading", { name: "Shift Tendean" }),
    ).toBeVisible();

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
