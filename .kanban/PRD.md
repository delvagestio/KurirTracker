# PRD — Project Requirements Document

## 1. Overview

**KurirTracker** adalah aplikasi web terpadu untuk pelacakan operasional armada kurir dan manajemen absensi. Aplikasi ini sudah dibangun sebagai aplikasi *full-stack* berbasis Next.js dengan dua antarmuka peran dalam satu orkestrator UI.

**Masalah yang diselesaikan**
- Pencatatan kehadiran kurir yang berpindah-pindah lokasi sulit diaudit karena tidak ada bukti tempat dan waktu yang melekat pada absensi.
- Pemilik armada tidak punya gambaran langsung tentang siapa yang sedang bekerja, di mana lokasi terakhir kurir, dan seberapa patuh armada terhadap target layanan (SLA).
- Rekap kerja untuk penagihan/penilaian masih manual, sehingga menyulitkan penyaringan data dan pembuatan laporan.

**Tujuan utama aplikasi**
1. Memungkinkan kurir mencatat *clock-in* dan *clock-out* dengan verifikasi swafoto dan penandaan koordinat GPS langsung dari peramban.
2. Menyediakan dashboard pemantauan bagi *owner*: kepatuhan SLA, status shift aktif, ringkasan harian, dan peta sebaran lokasi absensi terakhir.
3. Menyediakan penyaringan riwayat kehadiran, estimasi biaya shift, serta ekspor laporan ke CSV dan cetak PDF.
4. Menjaga pemisahan akses antara peran kurir dan peran owner melalui autentikasi dan kontrol akses berbasis peran.
5. Menyimpan seluruh data aplikasi — akun, kredensial, sesi, absensi, konfigurasi SLA, dan ringkasan harian — secara terpusat pada **satu penyimpanan: Firebase Realtime Database**, tanpa basis data relasional terpisah.

**Cakupan saat ini:** seluruh fitur di bawah sudah tersedia di aplikasi (bukan rencana pengembangan). Penyatuan penyimpanan ke Firebase Realtime Database adalah penyesuaian fondasi data yang menyertai dokumen ini.

## 2. Requirements

**Persyaratan fungsional**
- Pengguna dapat masuk memakai email, nomor HP, atau ID karyawan beserta kata sandi, atau lewat pintasan akun demo.
- Setelah masuk, aplikasi mengarahkan pengguna ke tampilan sesuai perannya: kurir atau owner.
- Kurir dapat mencatat absensi masuk dan keluar; setiap absensi membawa foto swafoto dan koordinat GPS.
- Jika kamera tidak tersedia atau izin ditolak, absensi tetap dapat dilanjutkan melalui kartu verifikasi cadangan (SVG).
- Beranda kurir menampilkan status shift hari ini, statistik personal, dan riwayat absensi.
- Owner dapat melihat metrik kepatuhan SLA, status shift aktif, ringkasan harian, dan peta sebaran hingga enam titik lokasi absensi terbaru.
- Owner dapat menyaring data absensi berdasarkan rentang tanggal atau kurir, melihat estimasi biaya shift, mengunduh CSV, dan mencetak PDF tanpa elemen navigasi.
- Pengguna dapat melihat detail akun dan mengakhiri sesi.

**Persyaratan non-fungsional**
- Aplikasi berjalan di peramban modern dengan Node.js `>=22.12.0`.
- Antarmuka responsif dengan tampilan kurir yang berfokus mobile dan tampilan owner yang berfokus dashboard.
- Animasi transisi menghormati preferensi *reduced motion* pengguna.
- Akses data dijaga oleh lapisan otorisasi (`requireKurirAuth`) dan validasi skema Zod sebelum diproses layanan domain.
- **Satu penyimpanan saja:** seluruh data (akun, kredensial, sesi, absensi, shift aktif, konfigurasi SLA, ringkasan harian) tersimpan di Firebase Realtime Database. Tidak ada PostgreSQL, ORM, atau basis data kedua.
- Kata sandi tidak pernah disimpan sebagai teks polos; hanya hash (scrypt) yang dicatat pada node kredensial.
- Data operasional bersifat *real-time*: perubahan absensi dan shift langsung terlihat oleh perangkat lain tanpa memuat ulang halaman.
- Aturan keamanan RTDB (`database.rules.json`) membatasi baca/tulis per peran; penulisan data absensi hanya boleh lewat lapisan server.

## 3. Core Features
- **3.1 Beranda Kurir** (Ringkasan Shift Hari Ini, Statistik Personal, Riwayat Absensi)
- **3.2 Absensi Kehadiran** (Mulai Clock-In, Clock-Out Shift, Pembaruan Status Shift)
- **3.3 Verifikasi Swafoto & Lokasi** (Ambil Foto Selfie, Kartu Verifikasi Cadangan SVG, Penandaan GPS)
- **3.4 Dashboard Owner** (Metrik Kepatuhan SLA, Status Shift Aktif, Ringkasan Harian)
- **3.5 Peta Sebaran Armada** (Titik Lokasi Terakhir maks 6 titik, Peta Vektor Sebaran SVG)
- **3.6 Ekspor Laporan** (Filter Tanggal & Kurir, Estimasi Biaya Shift, Unduh CSV, Cetak PDF no-print)
- **3.7 Masuk & Sesi** (Masuk dengan Kredensial email/HP/ID karyawan, Pintasan Akun Demo, Pengalihan Sesuai Peran)
- **3.8 Profil & Keluar** (Lihat Detail Akun, Keluar Sesi hapus sesi dari RTDB)

## 4. User Flow
- **Login:** normalkan kunci -> cari `userIndex` -> verifikasi hash scrypt di `credentials` -> buat sesi di `sessions` (hash token, masa berlaku, peran) -> cookie httpOnly -> arahkan ke kurir/owner.
- **Absensi:** selfie/kartu cadangan SVG + GPS -> `kurirApi` -> `requireKurirAuth` + Zod -> `kurir.service.ts` -> simpan `attendance`, `activeShifts`, `dailySummary` (+ `auditLog`) -> update real-time.
- **Kondisi khusus:**
  - Kamera ditolak -> SVG fallback;
  - GPS belum siap/mati -> tahan submit sampai lokasi tersedia atau ditangani sesuai status perangkat;
  - Kredensial invalid -> status invalid;
  - Sesi kedaluwarsa/tidak dikenal -> bersihkan sesi & minta masuk ulang;
  - Reduced motion aktif -> animasi diminimalkan.

## 5. Architecture
- **3 lapisan:**
  1. **Klien:** `KurirTrackerApp`, views, `kurirApi`
  2. **Layanan Next.js App Router:** `kurir-auth.ts` (`requireKurirAuth`), `auth.service.ts`, `permissions.ts` (RBAC kurir/owner), `validators/kurir.ts` (Zod), `kurir.service.ts`, `firebase-rtdb.ts`
  3. **Penyimpanan Tunggal:** Firebase RTDB
- Semua akses data melewati `firebase-rtdb.ts` (Firebase Admin SDK + fallback REST API + local JSON / emulator).
- Autentikasi kustom di atas RTDB: `node:crypto` scrypt, node `sessions`, cookie httpOnly; `kurir-auth.ts` validasi cookie/Bearer/query param + masa berlaku + peran dari `users`.
- Next.js App Router mendukung static export.

## 6. Database Schema (Firebase RTDB)

### 6.1 Struktur Node
- `users/{userId}`: profil (`nama`, `email`, `noHp`, `idKaryawan`, `peran` kurir/owner, `statusAktif`, `avatarUrl`, `tarifPerJam`, `createdAt`, `updatedAt` + backward-compat fields).
- `userIndex/{kunciLogin}`: email/noHp/idKaryawan (huruf kecil, tanpa spasi; sanitasi karakter ilegal RTDB key seperti `.` `#` `$` `[` `]` `/`) -> `userId`.
- `credentials/{userId}`: `passwordHash` (scrypt), `salt`, `algoritma`, `diubahPada`. Tertutup total untuk klien.
- `sessions/{sessionId}`: `userId`, `peran`, `tokenHash`, `dibuatPada`, `kedaluwarsaPada`, `lastSeenAt`, `userAgent`.
- `attendance/{attendanceId}` (dan kompatibilitas data lama): `userId`, `tipe`, `waktu`, `tanggal`, `shiftId`, `fotoVerifikasi`, `koordinat` (`lat`, `lng`, `akurasi`), `statusSla`, denormalisasi nama kurir & tarif.
- `activeShifts/{tanggal}/{userId}`: `shiftId`, `clockInAt`, `clockOutAt`, `status`, `attendanceMasukId`, `attendanceKeluarId`, `totalMenit`, `statusSla`.
- `slaConfig`: `targetMasuk`, `targetKeluar`, `toleransiMenit`, `ambangKepatuhan`, `diperbaruiPada`, `diperbaruiOleh`.
- `dailySummary/{tanggal}/{userId}`: `jumlahShift`, `totalMenit`, `terlambat`, `kepatuhan`, `biayaEstimasi`.
- `auditLog/{logId}`: `userId`, `aksi`, `waktu`, `detail`.

### 6.2 Indeks & Aturan Keamanan (`database.rules.json`)
Indeks (`.indexOn`):
- `attendance`: `userId`, `tanggal`, `waktu`
- `activeShifts/{tanggal}`: `userId`, `status`
- `dailySummary/{tanggal}`: `userId`
- `sessions`: `userId`, `tokenHash`
- `auditLog`: `userId`, `waktu`

Aturan keamanan:
- `credentials` tertutup total untuk klien;
- `sessions` hanya via server;
- `attendance`/`activeShifts`/`dailySummary` baca oleh pemilik/owner, tulis hanya lewat server;
- `slaConfig` ubah hanya oleh owner.

Transaksi: clock-in/clock-out menulis ke `attendance`, `activeShifts`, `dailySummary` dalam satu rangkaian update.

Pemindahan dari skema lama: hentikan PostgreSQL, Drizzle, Better Auth, dan skrip migrasi/`db:*`.

## 7. Tech Stack
- Next.js App Router (mendukung static export), React 19, TypeScript, Node.js `>=22.12.0`
- Firebase RTDB + Firebase Admin SDK (+ REST fallback + local JSON + Firebase Emulator Suite)
- Autentikasi kustom `node:crypto` scrypt + cookie httpOnly + `permissions.ts` + `kurir-auth.ts`
- Tanpa PostgreSQL, Drizzle ORM, atau Better Auth
- Tailwind CSS v4, Radix/shadcn/ui, Lucide React, `motion/react`, Zod, peta vektor SVG
- Playwright E2E, unit & integration tests (`npm test`), Firebase Emulator Suite (`npm run emulators`), ESLint, Prettier, `npm run setup`, `npm run dev`, `npm run doctor`, `npm run test:e2e`, `scripts/create-variant.mjs`.
