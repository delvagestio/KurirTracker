# Kanban Board — KurirTracker

> Auto-generated from `.kanban/tasks.json` | Updated: 2026-12-01T07:54:31.525Z

**Progress:** `[####################] 100% (19/19)`
- **Done:** 19 | **Doing:** 0 | **To Do:** 0 | **Failed:** 0

## Ringkasan Fitur

| Fitur | Status | Progress |
| --- | --- | --- |
| Fondasi Penyimpanan Tunggal Firebase RTDB & Konfigurasi (`fondasi-rtdb`) | Done | 5/5 |
| Autentikasi Kustom Scrypt, Sesi RTDB & RBAC (`autentikasi-rbac`) | Done | 3/3 |
| Layanan Domain Absensi, Shift Aktif, SLA & API Routes (`absensi-operasional`) | Done | 2/2 |
| Integrasi Frontend Aman, GPS Gating, Motion & Real-Time (`integrasi-ui`) | Done | 5/5 |
| Tooling Lokal, Pengujian Unit/Integrasi/E2E & Dokumentasi (`verifikasi-tooling`) | Done | 4/4 |

## Phase 1 (5/5)

### Layer: backend

- [x] `fondasi-rtdb/skema-tipe-validasi` — **Perbarui tipe RTDB PRD v2 & skema validator Zod** (Fondasi Penyimpanan Tunggal Firebase RTDB & Konfigurasi)
- [x] `fondasi-rtdb/lapisan-akses-rtdb` — **Refaktor lapisan akses RTDB tunggal dengan multi-path update & emulator** (Fondasi Penyimpanan Tunggal Firebase RTDB & Konfigurasi) *(deps: fondasi-rtdb/skema-tipe-validasi)*
- [x] `fondasi-rtdb/aturan-keamanan-rtdb` — **Kunci aturan keamanan & indeks Firebase RTDB (database.rules.json)** (Fondasi Penyimpanan Tunggal Firebase RTDB & Konfigurasi) *(deps: fondasi-rtdb/skema-tipe-validasi)*

### Layer: infra

- [x] `fondasi-rtdb/migrasi-konfigurasi-next-firebase` — **Selaraskan next.config.ts, firebase.json, .env.example & package.json** (Fondasi Penyimpanan Tunggal Firebase RTDB & Konfigurasi)
- [x] `fondasi-rtdb/hapus-sisa-postgres-drizzle` — **Hapus artefak PostgreSQL/Drizzle/Better Auth & perbarui Dockerfile/create-variant** (Fondasi Penyimpanan Tunggal Firebase RTDB & Konfigurasi) *(deps: fondasi-rtdb/migrasi-konfigurasi-next-firebase)*

## Phase 2 (5/5)

### Layer: backend

- [x] `autentikasi-rbac/rbac-permissions` — **Bangun modul RBAC murni KurirTracker (src/lib/permissions.ts)** (Autentikasi Kustom Scrypt, Sesi RTDB & RBAC) *(deps: fondasi-rtdb/skema-tipe-validasi)*
- [x] `autentikasi-rbac/layanan-auth-scrypt` — **Implementasi layanan autentikasi scrypt, userIndex & sesi RTDB** (Autentikasi Kustom Scrypt, Sesi RTDB & RBAC) *(deps: fondasi-rtdb/lapisan-akses-rtdb, autentikasi-rbac/rbac-permissions)*
- [x] `autentikasi-rbac/middleware-kurir-auth` — **Perkuat lapisan otorisasi & cookie httpOnly (src/lib/kurir-auth.ts)** (Autentikasi Kustom Scrypt, Sesi RTDB & RBAC) *(deps: autentikasi-rbac/layanan-auth-scrypt)*
- [x] `absensi-operasional/layanan-domain-kurir` — **Refaktor kurir.service.ts untuk transaksi multi-path atomik, auditLog & SLA** (Layanan Domain Absensi, Shift Aktif, SLA & API Routes) *(deps: fondasi-rtdb/lapisan-akses-rtdb, autentikasi-rbac/rbac-permissions)*
- [x] `absensi-operasional/api-routes-kurir` — **Buat seluruh Next.js App Router API routes di src/app/api/kurir/*** (Layanan Domain Absensi, Shift Aktif, SLA & API Routes) *(deps: autentikasi-rbac/middleware-kurir-auth, absensi-operasional/layanan-domain-kurir)*

## Phase 3 (5/5)

### Layer: frontend

- [x] `integrasi-ui/providers-reduced-motion-layout` — **Aktifkan MotionConfig reduced motion di RootLayout & poles styling cetak** (Integrasi Frontend Aman, GPS Gating, Motion & Real-Time)
- [x] `integrasi-ui/klien-api-cookie` — **Refaktor kurir-client-api.ts untuk memanggil /api/kurir/* via cookie httpOnly** (Integrasi Frontend Aman, GPS Gating, Motion & Real-Time) *(deps: fondasi-rtdb/skema-tipe-validasi)*
- [x] `integrasi-ui/orkestrator-sesi-realtime` — **Perbarui KurirTrackerApp, LoginView & ProfileView untuk sesi cookie & real-time** (Integrasi Frontend Aman, GPS Gating, Motion & Real-Time) *(deps: integrasi-ui/providers-reduced-motion-layout, integrasi-ui/klien-api-cookie)*
- [x] `integrasi-ui/absensi-gps-gating-selfie` — **Tambahkan GPS readiness gating & verifikasi selfie SVG di alur absensi kurir** (Integrasi Frontend Aman, GPS Gating, Motion & Real-Time) *(deps: integrasi-ui/klien-api-cookie, integrasi-ui/orkestrator-sesi-realtime)*
- [x] `integrasi-ui/dashboard-owner-sla-ekspor` — **Lengkapi Dashboard Owner (SLA config, dailySummary, peta 6 titik) & Ekspor CSV/PDF** (Integrasi Frontend Aman, GPS Gating, Motion & Real-Time) *(deps: integrasi-ui/klien-api-cookie, integrasi-ui/orkestrator-sesi-realtime)*

## Phase 4 (4/4)

### Layer: infra

- [x] `verifikasi-tooling/skrip-setup-doctor-test` — **Perbarui scripts/setup, prepare, doctor, lib & test runner untuk Firebase RTDB** (Tooling Lokal, Pengujian Unit/Integrasi/E2E & Dokumentasi) *(deps: fondasi-rtdb/hapus-sisa-postgres-drizzle)*
- [x] `verifikasi-tooling/unit-integration-tests` — **Tulis unit & integration tests untuk auth scrypt, RBAC, RTDB & layanan kurir** (Tooling Lokal, Pengujian Unit/Integrasi/E2E & Dokumentasi) *(deps: absensi-operasional/api-routes-kurir, verifikasi-tooling/skrip-setup-doctor-test)*
- [x] `verifikasi-tooling/playwright-e2e-kurir` — **Perbarui playwright.config.ts & tulis Playwright E2E KurirTracker** (Tooling Lokal, Pengujian Unit/Integrasi/E2E & Dokumentasi) *(deps: integrasi-ui/absensi-gps-gating-selfie, integrasi-ui/dashboard-owner-sla-ekspor, verifikasi-tooling/skrip-setup-doctor-test)*
- [x] `verifikasi-tooling/dokumentasi-ci-prd2` — **Sinkronkan README.md, AGENTS.md, docs/ & GitHub Actions CI ke PRD Versi 2** (Tooling Lokal, Pengujian Unit/Integrasi/E2E & Dokumentasi) *(deps: verifikasi-tooling/skrip-setup-doctor-test)*
