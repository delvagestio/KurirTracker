# KurirTracker — Firebase RTDB Edition (PRD v2)

Versi ini menyatukan seluruh penyimpanan aplikasi ke **Firebase Realtime Database** tanpa PostgreSQL, Drizzle ORM, atau Better Auth.

Perubahan arsitektur utama:

- Penyimpanan tunggal RTDB (`users`, `userIndex`, `credentials`, `sessions`, `attendance`, `activeShifts`, `slaConfig`, `dailySummary`, `auditLog`).
- Autentikasi kustom server-side dengan `node:crypto` `scrypt` + `timingSafeEqual`, SHA-256 `tokenHash`, dan cookie `HttpOnly`.
- Kontrol akses berbasis peran murni TypeScript (`kurir` vs `owner`) di `src/lib/permissions.ts` dan `src/lib/kurir-auth.ts`.
- Transaksi multi-path RTDB atomik (`rtdbMultiUpdate`) untuk clock-in dan clock-out.
- Pengujian unit/integrasi (`npm test`) dan Playwright E2E (`npm run test:e2e`) berjalan terisolasi menggunakan local JSON RTDB sementara tanpa Docker.
