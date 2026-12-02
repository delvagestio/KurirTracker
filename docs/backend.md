# Backend Standard — KurirTracker (Firebase RTDB)

Seluruh backend KurirTracker berjalan melalui Next.js App Router Route Handlers (`/api/kurir/*`) dengan penyimpanan tunggal **Firebase Realtime Database**.

```text
HTTP request
  → src/app/api/kurir/**/route.ts
  → src/lib/kurir-auth.ts: requireKurirAuth / requireKurirPermission + Origin check
  → src/validators/kurir.ts: validasi Zod ketat
  → src/services/auth.service.ts atau src/services/kurir.service.ts
  → src/lib/firebase-rtdb.ts: Firebase Admin SDK / REST / Emulator / local JSON
```

## Autentikasi & Sesi (`auth.service.ts` + `kurir-auth.ts`)

1. Kunci login (email, nomor HP, atau ID karyawan) dinormalisasi (huruf kecil, tanpa spasi/tanda hubung) dan disanitasi agar aman sebagai key RTDB (`userIndex/{kunciLogin}`).
2. Kata sandi diverifikasi terhadap `credentials/{userId}` menggunakan `node:crypto` `scrypt` + `timingSafeEqual`. Kata sandi teks polos tidak pernah disimpan di `users` atau dikirim ke browser.
3. Sesi baru disimpan pada `sessions/{sessionId}` hanya dalam bentuk SHA-256 `tokenHash` bersama `peran`, `dibuatPada`, `kedaluwarsaPada`, `lastSeenAt`, dan `userAgent`.
4. Token mentah dikirim ke browser melalui cookie `HttpOnly` (`kurirtrack_token`, `SameSite=Lax`, `Secure` di produksi). Header `Authorization: Bearer` dan query `?token=` (untuk unduh CSV) juga didukung oleh `requireKurirAuth`.
5. Saat sesi tidak dikenal atau melewati `kedaluwarsaPada`, server menghapus sesi dari RTDB, membersihkan cookie, dan mengembalikan `401`.
6. Mutasi berbasis cookie memverifikasi header `Origin` untuk mencegah CSRF lintas situs.

## Kontrol Akses Berbasis Peran (`src/lib/permissions.ts`)

`src/lib/permissions.ts` mendefinisikan matriks izin murni TypeScript untuk dua peran:

- **`kurir`**: membaca/mencatat absensi sendiri (`clock-in`/`clock-out`), melihat shift sendiri, dan membaca konfigurasi SLA.
- **`owner`**: seluruh hak pantau lintas kurir (`couriers`), membaca semua absensi dan ringkasan harian, memperbarui `slaConfig`, mengunduh laporan CSV, dan mengakses `auditLog`.

Menyembunyikan tombol di UI tidak pernah menjadi kontrol akses. Endpoint khusus owner wajib dijaga oleh `requireKurirPermission` dan mengembalikan `403` untuk peran `kurir`.

## Kontrak Endpoint `/api/kurir/*`

| Method & Path                          | Akses       | Keterangan                                                                     |
| -------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `GET /api/kurir/health`                | Publik      | Status layanan, mode penyimpanan RTDB, dan daftar node RTDB                    |
| `POST /api/kurir/auth/login`           | Publik      | Login kredensial; set cookie `HttpOnly` `kurirtrack_token` (`401` invalid)     |
| `POST /api/kurir/auth/logout`          | Auth/Publik | Hapus sesi dari RTDB, catat `auditLog`, hapus cookie                           |
| `GET /api/kurir/auth/me`               | Auth        | Kembalikan profil sesi aktif (`401` + clear cookie jika expired)               |
| `GET /api/kurir/couriers`              | Owner RBAC  | Daftar kurir + shift aktif (`403` untuk kurir)                                 |
| `GET /api/kurir/attendance`            | Auth        | Riwayat absensi (kurir scoped ke dirinya sendiri), `slaConfig`, summary        |
| `POST /api/kurir/attendance/clock-in`  | Auth        | Catat masuk atomik (`attendance`, `activeShifts`, `dailySummary`, `auditLog`)  |
| `POST /api/kurir/attendance/clock-out` | Auth        | Catat keluar atomik (`attendance`, `activeShifts`, `dailySummary`, `auditLog`) |
| `GET /api/kurir/sla-config`            | Auth        | Ambil konfigurasi SLA aktif                                                    |
| `PATCH /api/kurir/sla-config`          | Owner RBAC  | Ubah konfigurasi SLA + metadata pembaruan + `auditLog` (`403` kurir)           |
| `GET /api/kurir/export/csv`            | Owner RBAC  | Ekspor laporan CSV UTF-8 dengan BOM + `auditLog` (`403` kurir)                 |

## Transaksi Multi-Path RTDB

`performClockIn` dan `performClockOut` menulis pembaruan `attendance`, `activeShifts/{tanggal}/{userId}`, `dailySummary/{tanggal}/{userId}`, dan `auditLog/{logId}` dalam **satu panggilan `rtdbMultiUpdate`** sehingga data tetap konsisten di semua mode penyimpanan (Firebase Admin SDK, REST, Emulator, dan local JSON).
