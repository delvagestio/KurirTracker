# Architecture — KurirTracker (PRD v2)

KurirTracker menggunakan arsitektur tiga lapis dalam satu aplikasi Next.js App Router dengan **satu penyimpanan tunggal: Firebase Realtime Database (RTDB)**.

```text
src/
  app/
    layout.tsx                         RootLayout + <Providers> (MotionConfig reducedMotion="user")
    page.tsx                           Entrypoint orkestrator KurirTracker
    globals.css                        Tailwind v4 tokens, @media print .no-print, reduced-motion
    api/kurir/
      health/route.ts                  GET status layanan & mode penyimpanan RTDB
      auth/login/route.ts              POST login scrypt + cookie HttpOnly
      auth/logout/route.ts             POST hapus sesi RTDB + cookie
      auth/me/route.ts                 GET profil sesi aktif
      couriers/route.ts                GET daftar kurir & shift aktif (Owner RBAC)
      attendance/route.ts              GET riwayat absensi, slaConfig, dailySummary
      attendance/clock-in/route.ts     POST absensi masuk (multi-path RTDB atomik)
      attendance/clock-out/route.ts    POST absensi keluar (multi-path RTDB atomik)
      sla-config/route.ts              GET/PATCH konfigurasi SLA (PATCH Owner RBAC)
      export/csv/route.ts              GET unduh laporan CSV UTF-8 (Owner RBAC)
  components/
    providers.tsx                      MotionConfig reducedMotion="user"
    ui/                                Primitif shadcn/ui
    kurir/                             Orkestrator & tampilan peran Kurir/Owner
  lib/
    firebase-rtdb.ts                   Gerbang tunggal RTDB (Admin SDK, REST, Emulator, local JSON)
    permissions.ts                     Matriks RBAC murni TypeScript (kurir | owner)
    kurir-auth.ts                      requireKurirAuth, requireKurirPermission, cookie HttpOnly, CSRF Origin
    kurir-client-api.ts                Klien HTTP browser -> /api/kurir/* (credentials: "include")
  services/
    auth.service.ts                    Hash/verifikasi scrypt, userIndex, sessions tokenHash, auditLog
    kurir.service.ts                   Domain absensi, activeShifts, dailySummary, slaConfig, CSV
  validators/
    kurir.ts                           Skema Zod ketat untuk seluruh input API
  types/
    kurir.ts                           Kontrak tipe RTDB & API PRD v2
database.rules.json                    Aturan keamanan ketat & indeks .indexOn RTDB
firebase.json                          Konfigurasi rules, hosting, dan RTDB Emulator (port 9000)
scripts/                               setup, prepare, doctor, test runner, build:export, create-variant
tests/                                 Unit & integration tests (node --test + local RTDB terisolasi)
e2e/                                   Playwright E2E tests (port 3101 + local RTDB terisolasi)
```

## Lapisan & Alur Data

1. **Klien (`KurirTrackerApp` & `kurirApi`)**: Semua komunikasi ke server melalui `/api/kurir/*` memakai cookie `HttpOnly` (`credentials: "include"`). Browser tidak pernah memverifikasi kata sandi atau menulis langsung ke RTDB.
2. **Layanan Next.js App Router**: Route handler memverifikasi sesi (`requireKurirAuth`), hak akses peran (`requireKurirPermission`), header `Origin` untuk mutasi berbasis cookie, serta input melalui Zod sebelum memanggil `auth.service.ts` atau `kurir.service.ts`.
3. **Penyimpanan Tunggal Firebase RTDB**: Seluruh operasi baca/tulis melewati `src/lib/firebase-rtdb.ts`.

## Struktur Node Firebase RTDB

- `users/{userId}`: profil pengguna (`nama`/`name`, `email`, `phone`, `employeeId`, `role`/`peran`, `statusAktif`, `tarifPerJam`, `dailyRate`, dsb.) tanpa kata sandi teks polos.
- `userIndex/{kunciLogin}`: peta normalisasi kunci login (email, nomor HP, ID karyawan) yang telah disanitasi dari karakter ilegal RTDB (`.#$[]/`) menuju `userId`.
- `credentials/{userId}`: `{ passwordHash, salt, algoritma: "scrypt", diubahPada }` — tertutup total untuk klien.
- `sessions/{sessionId}`: `{ sessionId, userId, peran, tokenHash, dibuatPada, kedaluwarsaPada, lastSeenAt, userAgent }` — hanya via server.
- `attendance/{attendanceId}`: bukti absensi, foto verifikasi / SVG cadangan, koordinat GPS (`lat`, `lng`, `akurasi`), status SLA, dan denormalisasi nama kurir & tarif.
- `activeShifts/{tanggal}/{userId}`: status shift aktif per tanggal dan kurir.
- `slaConfig`: target jam masuk/keluar, toleransi keterlambatan, ambang kepatuhan, tarif harian, insentif, dan metadata pembaruan.
- `dailySummary/{tanggal}/{userId}`: agregasi harian jumlah shift, total menit, keterlambatan, kepatuhan, dan estimasi biaya.
- `auditLog/{logId}`: catatan jejak audit login, logout, clock-in, clock-out, pembaruan SLA, dan ekspor CSV.

## Mode Build Next.js

- **Default (`npm run build`)**: Mode server App Router agar seluruh `/api/kurir/*` Route Handlers aktif.
- **Container (`NEXT_STANDALONE=1`)**: Output `standalone` untuk `Dockerfile`.
- **Static Export (`npm run build:export` / `NEXT_STATIC_EXPORT=1`)**: Menghasilkan `out/` untuk hosting statis.
