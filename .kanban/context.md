# KurirTracker — Audit Codebase & Gap Analysis (PRD Versi 2)

## 1. Ringkasan Audit Codebase Saat Ini

| Area | Kondisi Eksisting | Gap terhadap PRD Versi 2 |
| --- | --- | --- |
| **Storage & Dependencies** | `package.json` masih memuat `better-auth`, `drizzle-orm`, `pg`, `@types/pg`, `drizzle-kit`. Masih ada `drizzle/`, `drizzle.config.ts`, `compose.dev.yaml`, `compose.test.yaml`, `scripts/postgres.mjs`, `scripts/database.mjs`, `scripts/migrate.mjs`, `scripts/set-role.mjs`, `scripts/test-setup.mjs`. | Harus 100% single storage **Firebase Realtime Database**; hapus seluruh paket & artefak PostgreSQL, Drizzle ORM, dan Better Auth. |
| **`next.config.ts` vs API Routes** | `output: "export"` di-hardcode di `next.config.ts`, dan folder `src/app/api/` belum ada sama sekali. | `output: "export"` menonaktifkan Route Handlers di Next.js 16. Solusi: default server mode untuk Route Handlers `/api/kurir/*`, dan aktifkan `output: "export"` secara kondisional via env `NEXT_STATIC_EXPORT=1` (`npm run build:export`) + `output: "standalone"` via `NEXT_STANDALONE=1`. |
| **Autentikasi & Kredensial** | Password disimpan **teks polos** (`"password123"`) di `users/{userId}` (`src/lib/firebase-rtdb.ts`). `src/lib/kurir-client-api.ts` mem-fetch node `users` langsung di browser, membandingkan password di klien, dan menulis token mentah ke `sessions/{token}` serta `localStorage`. | Wajib pindah ke server: `src/services/auth.service.ts` dengan `node:crypto` `scrypt` (`salt` + `passwordHash` di `credentials/{userId}`), pencarian cepat via `userIndex/{kunciLogin}`, sesi di `sessions/{sessionId}` dengan SHA-256 `tokenHash`, `kedaluwarsaPada`, `peran`, `lastSeenAt`, `userAgent`, dan cookie `httpOnly`. |
| **RBAC (`permissions.ts`)** | `src/lib/permissions.ts` masih mengimpor `better-auth/plugins/access` dengan resource starter `notes` (`user`/`admin`). | Tulis ulang `src/lib/permissions.ts` dalam TypeScript murni untuk peran `kurir` & `owner` dan resource KurirTracker (`attendance`, `shifts`, `couriers`, `slaConfig`, `reports`, `auditLog`). |
| **RTDB Layer (`firebase-rtdb.ts`)** | `FIREBASE_RTDB_URL` di-hardcode sehingga mode local JSON tidak pernah dipakai; tidak mendukung `FIREBASE_DATABASE_EMULATOR_HOST`, `FIREBASE_DATABASE_URL`, atau multi-path atomic update; `savePhotoDataUrl` menulis ke disk lokal `public/uploads`. | Dukung urutan resolusi: `KURIR_STORAGE_MODE=local` / `KURIR_LOCAL_RTDB_PATH` -> `FIREBASE_DATABASE_EMULATOR_HOST` -> `FIREBASE_DATABASE_URL` (Admin SDK -> REST fallback) -> fallback local JSON `.data/rtdb-local.json`. Tambahkan `rtdbMultiUpdate` untuk transaksi atomik clock-in/clock-out. Simpan foto verifikasi / SVG aman di RTDB (validasi ukuran via Zod) tanpa ketergantungan disk lokal. |
| **RTDB Security Rules** | `database.rules.json` terbuka lebar (`".read": true, ".write": true`) dengan indeks lama saja. | Kunci `credentials`, `sessions`, `userIndex` (`false` untuk klien); tulis server-only (`".write": false`); baca berbasis peran (`owner` atau `auth.uid === $userId`); tambahkan semua `.indexOn` sesuai PRD Bagian 6.2. |
| **API Routes (`src/app/api/kurir/*`)** | Belum ada route handler sama sekali. | Buat endpoint lengkap berjaga `requireKurirAuth`, RBAC `permissions.ts`, CSRF Origin check, dan Zod (`src/validators/kurir.ts`). |
| **Frontend (`kurir-client-api.ts`, Views)** | Browser mengakses RTDB langsung; `src/app/layout.tsx` tidak membungkus `children` dengan `<Providers>` (`MotionConfig reducedMotion="user"`); `ClockActionView.tsx` memakai koordinat default hardcoded sehingga submit tetap jalan walau GPS belum siap; belum ada auto-refresh real-time & editor `slaConfig` untuk owner. | Alihkan `kurir-client-api.ts` ke `/api/kurir/*` (`credentials: "include"`), aktifkan `<Providers>` di `layout.tsx`, tambah GPS readiness state machine di `ClockActionView.tsx`, auto-refresh real-time + penanganan sesi kedaluwarsa di `KurirTrackerApp.tsx`, dan editor `slaConfig` + ekspor CSV server di Owner views. |
| **Emulator, Scripts, Tests, Docs** | `firebase.json` belum punya blok `emulators.database`; `package.json` kehilangan script `setup`, `doctor`, `emulators`, `test`, `test:e2e`, `create:variant`; `scripts/*`, `tests/*`, `e2e/*`, `playwright.config.ts`, `Dockerfile`, `.github/workflows/ci.yml`, `README.md`, `AGENTS.md` masih versi starter PostgreSQL. | Perbarui seluruh skrip, tambahkan `emulators` di `firebase.json`, tulis unit/integration tests (`tests/`) dan Playwright E2E KurirTracker (`e2e/`), serta sinkronkan CI & dokumentasi. |

---

## 2. Kontrak Arsitektur Bersama (Backend ↔ Frontend ↔ Infra)

### 2.1 Backward Compatibility Skema RTDB
Node lama yang sudah ada: `users`, `attendance`, `activeShifts`, `slaConfig`, `dailySummary`.
Node baru sesuai PRD Versi 2: `userIndex`, `credentials`, `sessions`, `auditLog`.

- **`users/{userId}`**: Pertahankan field eksisting (`id, employeeId, name, email, phone, role, position, area, joinDate, status, vehicle, avatarUrl`) dan tambahkan field PRD v2 (`tarifPerJam`, `dailyRate`, `statusAktif`, `createdAt`, `updatedAt`). **Dilarang** menyimpan field `password` di `users/{userId}`.
- **`userIndex/{kunciLogin}`**: Normalisasi `email`, `phone` (hapus spasi/tanda hubung), dan `employeeId` (huruf kecil, tanpa spasi) lalu sanitasi karakter terlarang key RTDB (`.`, `#`, `$`, `[`, `]`, `/`) secara deterministik -> simpan `{ userId, updatedAt }` atau string `userId`.
- **`credentials/{userId}`**: `{ passwordHash, salt, algoritma: "scrypt", diubahPada }`.
- **`sessions/{sessionId}`**: `{ sessionId, userId, peran, tokenHash, dibuatPada, kedaluwarsaPada, lastSeenAt, userAgent }`.
- **`attendance/{attendanceId}`** *(+ pembacaan kompatibel untuk data lama `attendance/{YYYY-MM-DD}/{recordId}`)*: Menyimpan field eksisting (`id, userId, date, clockInAt, clockInLat, clockInLng, clockInAccuracy, clockInAddress, clockInPhoto, clockOutAt, clockOutLat, clockOutLng, clockOutAccuracy, clockOutAddress, clockOutPhoto, slaStatus, lateMinutes`) **plus** field PRD v2 (`tanggal, waktu, tipe, shiftId, fotoVerifikasi, koordinat: { lat, lng, akurasi }, statusSla, courierName, employeeId, hourlyRate, dailyRate`).
- **`activeShifts/{tanggal}/{userId}`** *(+ pembacaan fallback untuk legacy `activeShifts/{userId}`)*: Menyimpan `{ shiftId, userId, status, recordId, date, clockInAt, clockOutAt, attendanceMasukId, attendanceKeluarId, totalMenit, statusSla, slaStatus, lastLat, lastLng, lastAddress, updatedAt }`.
- **`dailySummary/{tanggal}/{userId}`** *(+ helper agregasi harian untuk dashboard)*: Menyimpan `{ userId, date, jumlahShift, totalMenit, terlambat, kepatuhan, biayaEstimasi, updatedAt }`.
- **`slaConfig`**: `{ clockInDeadline, targetMasuk, targetKeluar, lateToleranceMinutes, toleransiMenit, targetShiftHours, ambangKepatuhan, dailyRate, onTimeIncentive, diperbaruiPada, diperbaruiOleh }`.
- **`auditLog/{logId}`**: `{ id, userId, aksi, waktu, detail }`.

### 2.2 Kontrak API (`/api/kurir/*`)
Semua endpoint mutasi memvalidasi header `Origin` (bila ada cookie sesi) & skema Zod; semua endpoint terproteksi memakai `requireKurirAuth` (cookie `kurirtrack_token` httpOnly, `Authorization: Bearer`, atau `?token=` untuk download CSV).

| Method & Path | Akses | Request / Query | Response JSON / Content |
| --- | --- | --- | --- |
| `GET /api/kurir/health` | Publik | - | `{ ok, service, storageMode, rtdbNodes }` |
| `POST /api/kurir/auth/login` | Publik | `{ identifier, password }` | Set cookie httpOnly `kurirtrack_token`; `{ user, expiresAt }` (401 jika invalid) |
| `POST /api/kurir/auth/logout` | Auth / Publik | - | Hapus sesi di RTDB, tulis `auditLog`, hapus cookie; `{ ok: true }` |
| `GET /api/kurir/auth/me` | Auth | - | `{ user }` (401 + clear cookie jika sesi tidak valid/kedaluwarsa) |
| `GET /api/kurir/couriers` | Owner RBAC | - | `{ couriers: Array<SafeKurirUser & { activeShift }> }` (403 untuk kurir) |
| `GET /api/kurir/attendance` | Auth (scoped) | `?courierId=&startDate=&endDate=&activity=` | `{ records, slaConfig, dailySummary, dailySummaryByUser }` |
| `POST /api/kurir/attendance/clock-in` | Auth (`kurir`/`owner`) | `{ photoDataUrl, lat, lng, accuracy?, addressLabel? }` | `{ record }` (409 jika shift aktif masih terbuka) |
| `POST /api/kurir/attendance/clock-out` | Auth (`kurir`/`owner`) | `{ photoDataUrl, lat, lng, accuracy?, addressLabel? }` | `{ record }` (400 jika tidak ada shift aktif) |
| `GET /api/kurir/sla-config` | Auth | - | `{ slaConfig }` |
| `PATCH /api/kurir/sla-config` | Owner RBAC | Partial `SlaConfig` tervalidasi Zod | `{ slaConfig }` (403 untuk kurir) |
| `GET /api/kurir/export/csv` | Owner RBAC | `?courierId=&startDate=&endDate=&activity=` | `text/csv; charset=utf-8` dengan `Content-Disposition: attachment` |

---

## 3. Batasan Kepemilikan File Swarm (Strict Non-Overlapping)

- **`planner`**: `.kanban/**`
- **`backend-dev`**: `src/types/kurir.ts`, `src/validators/kurir.ts`, `src/lib/firebase-rtdb.ts`, `src/lib/permissions.ts`, `src/lib/kurir-auth.ts`, `src/services/auth.service.ts`, `src/services/kurir.service.ts`, `src/app/api/**`, `database.rules.json`
- **`frontend-dev`**: `src/lib/kurir-client-api.ts`, `src/components/kurir/**`, `src/components/providers.tsx`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/config/site.ts`
- **`infra-dev`**: `package.json`, `next.config.ts`, `firebase.json`, `.env.example`, `scripts/**`, `tests/**`, `e2e/**`, `playwright.config.ts`, `Dockerfile`, `.github/**`, `README.md`, `AGENTS.md`, `docs/**`, serta penghapusan artefak PostgreSQL/Drizzle/Better Auth usang.
