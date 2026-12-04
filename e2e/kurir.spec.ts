import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { getWibDateYmd, getWibDaysAgoYmd } from "../src/lib/geo-distance";

test.describe
  .serial("KurirTracker Production Mobile E2E (Firebase RTDB Local Store)", () => {
  let e2eCourierEmployeeId = "";

  const samplePngBuffer = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );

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

  test("courier mobile flow (390x844): 5-button menu, checkpoint gate, unified photo Clock-In -> 2 Checkpoints -> Clock-Out, WIB times, History detail no-crash", async ({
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
        vehicle: "Motor Kecil",
        vehiclePlate: "B 4821 SXT",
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

    const page = await context.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);

    // Login as Kurir
    await page.fill("#login-identifier", "budi.e2e@kurirtrack.id");
    await page.fill("#login-password", "password123");
    await page.getByTestId("login-submit-btn").click();

    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.getByText("Budi Santoso")).toBeVisible();
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Belum Clock-In",
    );
    await expect(page.getByTestId("beranda-start-time")).toContainText("-");
    await expect(page.getByTestId("beranda-end-time")).toContainText("-");

    // Verify floating Checkpoint dock is REMOVED and 5 quick menu buttons exist in exact order
    await expect(page.getByTestId("floating-checkpoint-btn")).toHaveCount(0);
    await expect(page.getByTestId("quick-menu-jadwal")).toBeVisible();
    await expect(page.getByTestId("quick-menu-timeoff")).toBeVisible();
    await expect(page.getByTestId("quick-menu-checkpoint")).toBeVisible();
    await expect(page.getByTestId("quick-menu-overtime")).toBeVisible();
    await expect(page.getByTestId("quick-menu-income")).toBeVisible();

    // Overtime & Income show "segera hadir" notice
    await page.getByTestId("quick-menu-overtime").click();
    await expect(page.getByTestId("feature-unavailable-notice")).toContainText(
      "segera hadir",
    );

    // Verify Checkpoint is blocked BEFORE Clock-In
    await page.getByTestId("quick-menu-checkpoint").click();
    await expect(page).toHaveURL(/\/checkpoint$/);
    await expect(page.getByTestId("checkpoint-clockin-required")).toBeVisible();
    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/beranda$/);

    // Verify HttpOnly session cookie & RBAC 403
    const cookies = await context.cookies();
    const sessionCookie = cookies.find((c) => c.name === "kurirtrack_token");
    expect(sessionCookie?.httpOnly).toBe(true);
    const rbacStatuses = await page.evaluate(async () => {
      const couriersRes = await fetch("/api/kurir/couriers", {
        credentials: "include",
      });
      const csvRes = await fetch("/api/kurir/export/csv", {
        credentials: "include",
      });
      return {
        couriers: couriersRes.status,
        csv: csvRes.status,
      };
    });
    expect(rbacStatuses).toEqual({ couriers: 403, csv: 403 });

    // Clock-In outside radius is blocked
    await context.setGeolocation({
      latitude: -6.2,
      longitude: 106.8,
      accuracy: 12,
    });
    await page.getByTestId("start-clock-in-btn").click();
    await expect(page).toHaveURL(/\/clock-in$/);
    await expect(page.getByTestId("gps-status-section")).toHaveAttribute(
      "data-location-status",
      "outside_radius",
    );
    await expect(page.getByTestId("selfie-locked-card")).toBeVisible();
    await expect(page.getByTestId("submit-attendance-btn")).toBeDisabled();

    // Move inside Hub Ampera radius -> watchPosition automatically unlocks photo capture
    await context.setGeolocation({
      latitude: -6.26152,
      longitude: 106.81064,
      accuracy: 12,
    });
    await expect(page.getByTestId("gps-status-section")).toHaveAttribute(
      "data-location-status",
      "valid",
    );
    await expect(page.getByTestId("unified-photo-capture")).toBeVisible();
    await expect(page.getByTestId("switch-camera-btn")).toBeVisible();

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

    // Beranda IMMEDIATELY shows WIB Jam Masuk (never "-")
    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Sedang Bertugas",
    );
    await expect(page.getByTestId("beranda-start-time")).toContainText("WIB");
    await expect(page.getByTestId("beranda-end-time")).toContainText("-");
    await expect(page.getByTestId("start-clock-in-btn")).toBeDisabled();
    await expect(page.getByTestId("start-clock-out-btn")).toBeEnabled();

    // Open Riwayat Absensi WHILE shift is still active (clockOutLat is null) and click detail -> NO CRASH
    await page.getByTestId("see-all-attendance-btn").click();
    await expect(page).toHaveURL(/\/riwayat$/);
    await expect(page.getByTestId("courier-history-view")).toBeVisible();
    await page.getByTestId("history-row-toggle").first().click();
    await expect(page.getByTestId("history-row-detail")).toBeVisible();
    await expect(page.getByText("Something Went Wrong")).toHaveCount(0);
    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/beranda$/);

    // Record Checkpoint #1 via 5-button quick menu using UNIFIED PhotoCaptureCard
    await context.setGeolocation({
      latitude: -6.24152,
      longitude: 106.81564,
      accuracy: 10,
    });
    await page.getByTestId("quick-menu-checkpoint").click();
    await expect(page).toHaveURL(/\/checkpoint$/);
    await expect(page.getByTestId("checkpoint-gps-section")).toHaveAttribute(
      "data-gps-status",
      "ready",
    );
    await page.getByTestId("toggle-checkpoint-photo-btn").click();
    await expect(page.getByTestId("unified-photo-capture")).toBeVisible();
    await page.fill("#checkpoint-label", "Drop Point Thamrin");
    await page.fill("#checkpoint-note", "Paket tiba di titik transit");
    await page.getByTestId("checkpoint-file-input").setInputFiles({
      name: "cp1.png",
      mimeType: "image/png",
      buffer: samplePngBuffer,
    });
    const cp1Promise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/checkpoints") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("submit-checkpoint-btn").click();
    expect((await cp1Promise).status()).toBe(201);
    await expect(page.getByTestId("checkpoint-save-success")).toBeVisible();

    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.getByTestId("beranda-route-summary")).toContainText(
      "1 Checkpoint",
    );

    // Return to Hub Ampera and perform Clock-Out
    await context.setGeolocation({
      latitude: -6.26152,
      longitude: 106.81064,
      accuracy: 12,
    });
    await page.getByTestId("start-clock-out-btn").click();
    await expect(page).toHaveURL(/\/clock-out$/);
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

    const clockOutResPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/attendance/clock-out") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("submit-attendance-btn").click();
    expect((await clockOutResPromise).status()).toBe(200);

    // Beranda IMMEDIATELY shows BOTH Jam Masuk & Jam Pulang in WIB
    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Shift Hari Ini Selesai",
    );
    await expect(page.getByTestId("beranda-start-time")).toContainText("WIB");
    await expect(page.getByTestId("beranda-end-time")).toContainText("WIB");

    // Open Profile, upload avatar, and Logout
    await page.getByTestId("beranda-profile-btn").click();
    await expect(page).toHaveURL(/\/profil$/);
    await page.getByTestId("toggle-profile-detail-btn").click();
    await expect(page.getByTestId("profile-employee-id")).toHaveText(
      e2eCourierEmployeeId,
    );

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

    await page.getByTestId("logout-btn").click();
    await expect(page).toHaveURL(/\/login$/);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);

    await context.close();
  });

  test("owner mobile-only flow (390x844): uniform mobile shell, 8-menu grid, SLA update, Rute & CP, Client Invoicing PDF/CSV, Shift Profile, and logout", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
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
    await expect(page.getByTestId("owner-dashboard-view")).toBeVisible();

    // Mobile-only shell: Status Kurir Hari Ini (top) -> 6-button Quick Menu (with Peta Live, without Kesesuaian/SLA) -> Aktivitas Kurir (no metrik card, no SLA section, no inline map)
    await expect(page.locator("header")).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Navigasi Bawah" }),
    ).toHaveCount(0);
    await expect(page.getByTestId("owner-fleet-status-section")).toBeVisible();
    await expect(page.getByTestId("owner-quick-menu")).toBeVisible();
    await expect(page.getByTestId("owner-activity-section")).toBeVisible();
    await expect(page.getByTestId("owner-menu-kurir")).toBeVisible();
    await expect(page.getByTestId("owner-menu-rute")).toBeVisible();
    await expect(page.getByTestId("owner-menu-rute")).toContainText("Live Map");
    await expect(page.getByTestId("owner-menu-ekspor")).toBeVisible();
    await expect(page.getByTestId("owner-menu-kesesuaian")).toHaveCount(0);
    await expect(page.getByTestId("owner-menu-sla")).toHaveCount(0);
    await expect(page.getByTestId("sla-config-section")).toHaveCount(0);
    await expect(page.getByTestId("map-cluster-card")).toHaveCount(0);

    // Live "Status Kurir Hari Ini" shows Budi Santoso "Selesai"
    const fleetSection = page.getByTestId("owner-fleet-status-section");
    await expect(fleetSection).toContainText("Budi Santoso");
    await expect(fleetSection).toContainText("Selesai");

    // Navigate to Fullscreen Peta Live & Rute Kurir (/rute) and expand checkpoint sheet
    await page.getByTestId("owner-menu-rute").click();
    await expect(page).toHaveURL(/\/rute$/);
    await expect(page.getByTestId("owner-route-monitor-view")).toBeVisible();
    await expect(page.getByTestId("live-map-canvas")).toBeVisible();
    await page.getByTestId("live-map-sheet-toggle").click();
    await expect(page.getByText("Drop Point Thamrin")).toBeVisible();
    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Navigate to Invoicing (/ekspor), fill Client Name, save invoice, verify CSV & PDF
    await page.getByTestId("owner-menu-ekspor").click();
    await expect(page).toHaveURL(/\/ekspor$/);
    await expect(page.getByTestId("export-report-view")).toBeVisible();

    await page
      .getByTestId("invoice-client-name-input")
      .fill("PT Logistik Nusantara");
    const invPostPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/invoices") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("save-invoice-btn").click();
    expect((await invPostPromise).status()).toBe(201);
    await expect(page.getByTestId("invoice-save-success")).toBeVisible();
    await expect(page.getByTestId("print-pdf-btn")).toBeVisible();
    await expect(page.getByTestId("export-csv-btn")).toBeVisible();

    const csvPayload = await page.evaluate(async () => {
      const res = await fetch(
        "/api/kurir/export/csv?clientName=PT+Logistik+Nusantara&invoiceNumber=INV-TEST-01",
        { credentials: "include" },
      );
      return {
        status: res.status,
        contentType: res.headers.get("content-type"),
        body: await res.text(),
      };
    });
    expect(csvPayload.status).toBe(200);
    expect(csvPayload.contentType).toContain("text/csv");
    expect(csvPayload.body).toContain(
      "Jumlah Checkpoint,Total Jarak (km),Ringkasan Rute",
    );
    expect(csvPayload.body).toContain("Drop Point Thamrin");
    expect(csvPayload.body).toContain("PT Logistik Nusantara");
    expect(csvPayload.body).toContain(e2eCourierEmployeeId);

    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Navigate to Kurir management (/kurir), verify Courier Management header without Muat Ulang button, 3 tabs (Akun Kurir, Profil Shift, Lokasi Kerja), dropdown filter + Tambah Kurir, and Shift Profile creation
    await page.getByTestId("owner-menu-kurir").click();
    await expect(page).toHaveURL(/\/kurir$/);
    await expect(page.getByText("Courier Management")).toBeVisible();
    await expect(page.getByText("Budi Santoso")).toBeVisible();
    await expect(page.getByTestId("refresh-couriers-btn")).toHaveCount(0);
    await expect(page.getByTestId("owner-tab-couriers")).toContainText(
      "Akun Kurir",
    );
    await expect(page.getByTestId("owner-tab-work-locations")).toContainText(
      "Lokasi Kerja",
    );
    await expect(page.getByTestId("courier-status-filter")).toBeVisible();
    await expect(page.getByTestId("create-courier-btn")).toBeVisible();
    await expect(
      page.getByText("Kelola Kurir, Geo-Tagging & Profil Shift"),
    ).toHaveCount(0);
    await expect(page.getByText(/Masuk \d{2}[:.]\d{2}/)).toBeVisible();

    // Verify Lokasi Kerja tab has default All Area profile
    await page.getByTestId("owner-tab-work-locations").click();
    await expect(page.getByTestId("work-locations-tab-panel")).toBeVisible();
    await expect(
      page.getByTestId("work-location-profile-card-all-area"),
    ).toBeVisible();
    await expect(page.getByTestId("owner-tab-couriers")).toBeVisible();

    await page.getByTestId("owner-tab-shift-profiles").click();
    await page.getByTestId("create-shift-profile-btn").click();
    await expect(page.getByTestId("shift-profile-form")).toBeVisible();
    await page.fill("#sp-name", "Shift Tendean");
    await page.fill("#sp-start", "09:00");
    await page.fill("#sp-end", "18:00");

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

    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Verify no horizontal overflow on 390px mobile viewport
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);

    // Verify Owner mobile-only sub-views stay cleanly inside the 430px shell even on wide desktop (1280x800)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByTestId("owner-menu-jadwal").click();
    await expect(page).toHaveURL(/\/jadwal$/);
    const scheduleFitsShell = await page.evaluate(() => {
      const main = document.querySelector("main");
      return main ? main.scrollWidth <= main.clientWidth + 2 : false;
    });
    expect(scheduleFitsShell).toBe(true);
    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.getByTestId("owner-menu-kurir").click();
    await expect(page).toHaveURL(/\/kurir$/);
    const kurirFitsShell = await page.evaluate(() => {
      const main = document.querySelector("main");
      return main ? main.scrollWidth <= main.clientWidth + 2 : false;
    });
    expect(kurirFitsShell).toBe(true);
    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.setViewportSize({ width: 390, height: 844 });

    // Navigate to Profil and Logout
    await page.getByTestId("owner-profile-btn").click();
    await expect(page).toHaveURL(/\/profil$/);
    await expect(page.getByTestId("page-back-btn")).toBeVisible();
    await page.getByTestId("logout-btn").click();
    await expect(page).toHaveURL(/\/login$/);

    await context.close();
  });

  test("R1 daily WIB reset without auto clock-out: unclosed yesterday shift resets clock-in UI, preserves history, rolls over at midnight, and allows new clock-in", async ({
    browser,
  }) => {
    const rtdbPath = process.env.KURIR_LOCAL_RTDB_PATH;
    expect(rtdbPath).toBeTruthy();

    const todayYmd = getWibDateYmd();
    const yesterdayYmd = getWibDaysAgoYmd(1);
    const tomorrowYmd = getWibDateYmd(new Date(Date.now() + 86_400_000));

    // Seed an unclosed shift from yesterday WIB for delvagestio
    const rtdbData = JSON.parse(fs.readFileSync(rtdbPath!, "utf8")) as Record<
      string,
      Record<string, unknown>
    >;
    const staleAttId = "att-e2e-yesterday-unclosed";
    rtdbData.attendance = rtdbData.attendance || {};
    rtdbData.attendance[staleAttId] = {
      id: staleAttId,
      userId: "usr-delvagestio",
      courierName: "Delva Gestio",
      employeeId: "KTR-0001",
      date: yesterdayYmd,
      tanggal: yesterdayYmd,
      waktu: `${yesterdayYmd}T09:00:00+07:00`,
      tipe: "clock_in",
      shiftId: `shift_${yesterdayYmd}_usr-delvagestio`,
      clockInAt: `${yesterdayYmd}T09:00:00+07:00`,
      clockInLat: -6.26152,
      clockInLng: 106.81064,
      clockInAccuracy: 10,
      clockInAddress: "Gudang Kemarin E2E",
      clockInPhoto:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      clockOutAt: null,
      clockOutLat: null,
      clockOutLng: null,
      clockOutAccuracy: null,
      clockOutAddress: null,
      clockOutPhoto: null,
      slaStatus: "on_time",
      statusSla: "on_time",
      lateMinutes: 0,
      hourlyRate: 18750,
      dailyRate: 150000,
      checkpointCount: 0,
      totalDistanceMeters: 0,
      routeLegs: [
        {
          type: "clock_in",
          sequence: 0,
          checkpointLogId: null,
          label: "Gudang Kemarin E2E",
          time: `${yesterdayYmd}T09:00:00+07:00`,
          lat: -6.26152,
          lng: 106.81064,
          distanceFromPrevMeters: 0,
          cumulativeDistanceMeters: 0,
          distanceMethod: "origin",
        },
      ],
    };
    rtdbData.activeShifts = rtdbData.activeShifts || {};
    rtdbData.activeShifts[yesterdayYmd] = {
      "usr-delvagestio": {
        shiftId: `shift_${yesterdayYmd}_usr-delvagestio`,
        userId: "usr-delvagestio",
        status: "working",
        recordId: staleAttId,
        date: yesterdayYmd,
        clockInAt: `${yesterdayYmd}T09:00:00+07:00`,
        clockOutAt: null,
        attendanceMasukId: staleAttId,
        attendanceKeluarId: null,
        totalMenit: 0,
        statusSla: "on_time",
        slaStatus: "on_time",
        lastLat: -6.26152,
        lastLng: 106.81064,
        lastAddress: "Gudang Kemarin E2E",
        updatedAt: `${yesterdayYmd}T09:00:00+07:00`,
      },
    };
    fs.writeFileSync(rtdbPath!, JSON.stringify(rtdbData, null, 2), "utf8");

    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      permissions: ["geolocation"],
      geolocation: { latitude: -6.26152, longitude: 106.81064, accuracy: 10 },
    });
    const page = await context.newPage();

    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await page.fill("#login-identifier", "delvagestio");
    await page.fill("#login-password", "password123");
    await page.getByTestId("login-submit-btn").click();

    await expect(page).toHaveURL(/\/beranda$/);
    // Reset state on new WIB day
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Belum Clock-In",
    );
    await expect(page.getByTestId("beranda-start-time")).toContainText("-");
    await expect(page.getByTestId("beranda-end-time")).toContainText("-");
    await expect(page.getByTestId("start-clock-in-btn")).toBeEnabled();
    await expect(page.getByTestId("start-clock-out-btn")).toBeDisabled();
    await expect(page.getByText("Gudang Kemarin E2E")).toBeVisible();
    await expect(page.getByText("Tanpa Clock-Out")).toBeVisible();

    // History preserves yesterday's unclosed shift as-is without fake clock-out
    await page.getByTestId("see-all-attendance-btn").click();
    await expect(page).toHaveURL(/\/riwayat$/);
    await page.fill("#history-start-date", yesterdayYmd);
    await expect(page.getByText("Gudang Kemarin E2E")).toBeVisible();
    await expect(page.getByText(/Tanpa Clock-Out/)).toBeVisible();
    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/beranda$/);

    // Courier performs a fresh Clock-In on today
    await page.getByTestId("start-clock-in-btn").click();
    await expect(page).toHaveURL(/\/clock-in$/);
    await expect(page.getByTestId("unified-photo-capture")).toBeVisible();
    await page.getByTestId("camera-file-input").setInputFiles({
      name: "clockin-day2.png",
      mimeType: "image/png",
      buffer: samplePngBuffer,
    });
    const ciResPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kurir/attendance/clock-in") &&
        res.request().method() === "POST",
    );
    await page.getByTestId("submit-attendance-btn").click();
    expect((await ciResPromise).status()).toBe(201);

    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.getByTestId("courier-shift-status")).toContainText(
      "Sedang Bertugas",
    );

    // Verify yesterday's record in RTDB was NEVER auto clocked-out
    const rtdbAfterClockIn = JSON.parse(fs.readFileSync(rtdbPath!, "utf8")) as {
      attendance: Record<string, Record<string, unknown>>;
    };
    const yesterdayRec = rtdbAfterClockIn.attendance[staleAttId];
    expect(yesterdayRec).toBeTruthy();
    expect(yesterdayRec.clockOutAt ?? null).toBeNull();
    expect(yesterdayRec.tipe).toBe("clock_in");

    // Verify open-tab automatic WIB midnight rollover using Playwright clock (23:59:55 -> 00:00:02 WIB)
    const clockPage = await context.newPage();
    let rolledOverServer = false;
    await clockPage.route("**/api/kurir/attendance*", async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as Record<string, unknown>;
      if (rolledOverServer) {
        json.serverDate = tomorrowYmd;
        json.currentShift = null;
      } else {
        json.serverDate = todayYmd;
      }
      await route.fulfill({ response, json });
    });

    await clockPage.clock.install({
      time: new Date(`${todayYmd}T23:59:55+07:00`),
    });
    await clockPage.goto("/beranda");
    await expect(clockPage.getByTestId("courier-shift-status")).toContainText(
      "Sedang Bertugas",
    );
    await expect(clockPage.getByTestId("start-clock-in-btn")).toBeDisabled();

    rolledOverServer = true;
    await clockPage.clock.runFor(6_500);

    await expect(clockPage.getByTestId("courier-shift-status")).toContainText(
      "Belum Clock-In",
    );
    await expect(clockPage.getByTestId("start-clock-in-btn")).toBeEnabled();

    await clockPage.close();
    await context.close();
  });

  test("R2 courier checkpoint deletion: active shift & completed previous-day shift UI + route consistency + 403 for other courier & owner", async ({
    browser,
    request,
    baseURL,
  }) => {
    const rtdbPath = process.env.KURIR_LOCAL_RTDB_PATH;
    expect(rtdbPath).toBeTruthy();

    const twoDaysAgoYmd = getWibDaysAgoYmd(2);
    const prevShiftId = "att-e2e-prev-completed";
    const prevCp1Id = "chk-e2e-prev-1";
    const prevCp2Id = "chk-e2e-prev-2";

    // Seed a completed shift from 2 days ago with 2 checkpoints for delvagestio
    const rtdbData = JSON.parse(fs.readFileSync(rtdbPath!, "utf8")) as Record<
      string,
      Record<string, unknown>
    >;
    rtdbData.checkpointLogs = rtdbData.checkpointLogs || {};
    rtdbData.checkpointLogs[prevCp1Id] = {
      id: prevCp1Id,
      userId: "usr-delvagestio",
      courierName: "Delva Gestio",
      employeeId: "KTR-0001",
      attendanceId: prevShiftId,
      shiftId: `shift_${twoDaysAgoYmd}_usr-delvagestio`,
      sequence: 1,
      date: twoDaysAgoYmd,
      tanggal: twoDaysAgoYmd,
      waktu: `${twoDaysAgoYmd}T10:00:00+07:00`,
      lat: -6.24152,
      lng: 106.81564,
      accuracy: 10,
      locationLabel: "CP Lama Pertahankan",
      note: null,
      photoDataUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      prevLat: -6.26152,
      prevLng: 106.81064,
      prevLabel: "Gudang Kemarin Selesai",
      distanceFromPrevMeters: 2292,
      cumulativeDistanceMeters: 2292,
      distanceMethod: "haversine",
      createdAt: `${twoDaysAgoYmd}T10:00:00+07:00`,
    };
    rtdbData.checkpointLogs[prevCp2Id] = {
      id: prevCp2Id,
      userId: "usr-delvagestio",
      courierName: "Delva Gestio",
      employeeId: "KTR-0001",
      attendanceId: prevShiftId,
      shiftId: `shift_${twoDaysAgoYmd}_usr-delvagestio`,
      sequence: 2,
      date: twoDaysAgoYmd,
      tanggal: twoDaysAgoYmd,
      waktu: `${twoDaysAgoYmd}T11:00:00+07:00`,
      lat: -6.21152,
      lng: 106.82564,
      accuracy: 10,
      locationLabel: "CP Lama Hapus",
      note: null,
      photoDataUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      prevLat: -6.24152,
      prevLng: 106.81564,
      prevLabel: "CP Lama Pertahankan",
      distanceFromPrevMeters: 3516,
      cumulativeDistanceMeters: 5808,
      distanceMethod: "haversine",
      createdAt: `${twoDaysAgoYmd}T11:00:00+07:00`,
    };
    rtdbData.attendance = rtdbData.attendance || {};
    rtdbData.attendance[prevShiftId] = {
      id: prevShiftId,
      userId: "usr-delvagestio",
      courierName: "Delva Gestio",
      employeeId: "KTR-0001",
      date: twoDaysAgoYmd,
      tanggal: twoDaysAgoYmd,
      waktu: `${twoDaysAgoYmd}T17:00:00+07:00`,
      tipe: "clock_out",
      shiftId: `shift_${twoDaysAgoYmd}_usr-delvagestio`,
      clockInAt: `${twoDaysAgoYmd}T08:00:00+07:00`,
      clockInLat: -6.26152,
      clockInLng: 106.81064,
      clockInAccuracy: 10,
      clockInAddress: "Gudang Kemarin Selesai",
      clockInPhoto:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      clockOutAt: `${twoDaysAgoYmd}T17:00:00+07:00`,
      clockOutLat: -6.26152,
      clockOutLng: 106.81064,
      clockOutAccuracy: 10,
      clockOutAddress: "Gudang Kemarin Selesai",
      clockOutPhoto:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      slaStatus: "on_time",
      statusSla: "on_time",
      lateMinutes: 0,
      hourlyRate: 18750,
      dailyRate: 150000,
      checkpointCount: 2,
      returnLegDistanceMeters: 5802,
      returnLegMethod: "haversine",
      totalDistanceMeters: 11610,
      routeLegs: [
        {
          type: "clock_in",
          sequence: 0,
          checkpointLogId: null,
          label: "Gudang Kemarin Selesai",
          time: `${twoDaysAgoYmd}T08:00:00+07:00`,
          lat: -6.26152,
          lng: 106.81064,
          distanceFromPrevMeters: 0,
          cumulativeDistanceMeters: 0,
          distanceMethod: "origin",
        },
        {
          type: "checkpoint",
          sequence: 1,
          checkpointLogId: prevCp1Id,
          label: "CP Lama Pertahankan",
          time: `${twoDaysAgoYmd}T10:00:00+07:00`,
          lat: -6.24152,
          lng: 106.81564,
          distanceFromPrevMeters: 2292,
          cumulativeDistanceMeters: 2292,
          distanceMethod: "haversine",
        },
        {
          type: "checkpoint",
          sequence: 2,
          checkpointLogId: prevCp2Id,
          label: "CP Lama Hapus",
          time: `${twoDaysAgoYmd}T11:00:00+07:00`,
          lat: -6.21152,
          lng: 106.82564,
          distanceFromPrevMeters: 3516,
          cumulativeDistanceMeters: 5808,
          distanceMethod: "haversine",
        },
        {
          type: "clock_out",
          sequence: 3,
          checkpointLogId: null,
          label: "Gudang Kemarin Selesai",
          time: `${twoDaysAgoYmd}T17:00:00+07:00`,
          lat: -6.26152,
          lng: 106.81064,
          distanceFromPrevMeters: 5802,
          cumulativeDistanceMeters: 11610,
          distanceMethod: "haversine",
        },
      ],
    };
    fs.writeFileSync(rtdbPath!, JSON.stringify(rtdbData, null, 2), "utf8");

    const origin = new URL(baseURL || "http://127.0.0.1:3000").origin;

    // Security check 1: Another courier (Budi) gets 403 trying to delete delvagestio's checkpoint
    await request.post("/api/kurir/auth/login", {
      headers: { Origin: origin },
      data: { identifier: "budi.e2e@kurirtrack.id", password: "password123" },
    });
    const otherCourierDelRes = await request.delete(
      `/api/kurir/checkpoints/${prevCp1Id}`,
      { headers: { Origin: origin } },
    );
    expect(otherCourierDelRes.status()).toBe(403);
    await request.post("/api/kurir/auth/logout", {
      headers: { Origin: origin },
    });

    // Security check 2: Owner/Administrator gets 403 trying to delete a courier's checkpoint
    await request.post("/api/kurir/auth/login", {
      headers: { Origin: origin },
      data: { identifier: "owner@kurirtrack.id", password: "password123" },
    });
    const ownerDelRes = await request.delete(
      `/api/kurir/checkpoints/${prevCp1Id}`,
      { headers: { Origin: origin } },
    );
    expect(ownerDelRes.status()).toBe(403);
    await request.post("/api/kurir/auth/logout", {
      headers: { Origin: origin },
    });

    // Courier Delva logs in on 390x844 mobile
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      permissions: ["geolocation"],
      geolocation: { latitude: -6.245, longitude: 106.815, accuracy: 10 },
    });
    const page = await context.newPage();

    await page.goto("/");
    await page.fill("#login-identifier", "delvagestio");
    await page.fill("#login-password", "password123");
    await page.getByTestId("login-submit-btn").click();
    await expect(page).toHaveURL(/\/beranda$/);

    // Record 2 checkpoints on today's active shift
    await page.getByTestId("quick-menu-checkpoint").click();
    await expect(page).toHaveURL(/\/checkpoint$/);
    await expect(page.getByTestId("checkpoint-gps-section")).toHaveAttribute(
      "data-gps-status",
      "ready",
    );

    const createActiveCp = async (label: string) => {
      const toggleBtn = page.getByTestId("toggle-checkpoint-photo-btn");
      if ((await toggleBtn.getAttribute("aria-expanded")) !== "true") {
        await toggleBtn.click();
      }
      await page.fill("#checkpoint-label", label);
      await page.getByTestId("checkpoint-file-input").setInputFiles({
        name: "cp.png",
        mimeType: "image/png",
        buffer: samplePngBuffer,
      });
      const cpPromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/kurir/checkpoints") &&
          res.request().method() === "POST",
      );
      await page.getByTestId("submit-checkpoint-btn").click();
      const cpRes = await cpPromise;
      expect(cpRes.status()).toBe(201);
      const cpJson = (await cpRes.json()) as { record: { id: string } };
      return cpJson.record.id;
    };

    const activeCp1Id = await createActiveCp("CP Aktif Salah");
    await context.setGeolocation({
      latitude: -6.225,
      longitude: 106.825,
      accuracy: 10,
    });
    const activeCp2Id = await createActiveCp("CP Aktif Benar");

    // Delete active shift's CP #1 via UI confirmation sheet
    await page.getByTestId("checkpoint-tab-history").click();
    await page.getByTestId(`delete-checkpoint-btn-${activeCp1Id}`).click();
    await expect(page.getByTestId("delete-checkpoint-sheet")).toBeVisible();
    const delActivePromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/kurir/checkpoints/${activeCp1Id}`) &&
        res.request().method() === "DELETE",
    );
    await page.getByTestId("confirm-delete-checkpoint-btn").click();
    expect((await delActivePromise).status()).toBe(200);

    await expect(page.getByTestId("checkpoint-delete-success")).toBeVisible();
    await expect(
      page.getByTestId(`checkpoint-log-item-${activeCp1Id}`),
    ).toHaveCount(0);
    await expect(
      page.getByTestId(`checkpoint-log-item-${activeCp2Id}`),
    ).toContainText("#1 · CP Aktif Benar");

    // Return to Beranda -> route summary reflects 1 Checkpoint immediately
    await page.getByTestId("page-back-btn").click();
    await expect(page).toHaveURL(/\/beranda$/);
    await expect(page.getByTestId("beranda-route-summary")).toContainText(
      "1 Checkpoint",
    );

    // Go to Riwayat (/riwayat) and delete CP#2 from the completed previous-day shift
    await page.getByTestId("see-all-attendance-btn").click();
    await expect(page).toHaveURL(/\/riwayat$/);
    await page.fill("#history-start-date", twoDaysAgoYmd);
    const prevRow = page
      .getByTestId("history-attendance-row")
      .filter({ hasText: "Gudang Kemarin Selesai" });
    await expect(prevRow).toBeVisible();
    await prevRow.getByTestId("history-row-toggle").click();
    await expect(
      prevRow.getByTestId(`history-delete-checkpoint-${prevCp2Id}`),
    ).toBeVisible();

    await prevRow.getByTestId(`history-delete-checkpoint-${prevCp2Id}`).click();
    await expect(
      page.getByTestId("history-delete-checkpoint-sheet"),
    ).toBeVisible();
    const delPrevPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/kurir/checkpoints/${prevCp2Id}`) &&
        res.request().method() === "DELETE",
    );
    await page.getByTestId("history-confirm-delete-checkpoint-btn").click();
    expect((await delPrevPromise).status()).toBe(200);

    await expect(
      page.getByTestId("history-checkpoint-delete-success"),
    ).toBeVisible();
    await expect(prevRow).toContainText("1 CP");
    await expect(prevRow).not.toContainText("CP Lama Hapus");
    await expect(prevRow).toContainText("CP Lama Pertahankan");

    // Check zero horizontal overflow on 390px mobile and 1280px desktop
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(mobileOverflow).toBe(false);

    await page.setViewportSize({ width: 1280, height: 800 });
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(desktopOverflow).toBe(false);

    await context.close();
  });
});
