# KurirTracker

Aplikasi web terpadu untuk pelacakan operasional armada kurir dan manajemen absensi berbasis **Next.js App Router, React 19, TypeScript, Tailwind CSS v4, Motion, Zod**, dan penyimpanan tunggal **Firebase Realtime Database (RTDB)**.

Seluruh data aplikasi — profil akun (`users`), indeks login (`userIndex`), kredensial hash scrypt (`credentials`), sesi (`sessions`), absensi (`attendance`), shift aktif (`activeShifts`), konfigurasi SLA (`slaConfig`), ringkasan harian (`dailySummary`), dan catatan audit (`auditLog`) — tersimpan terpusat di Firebase Realtime Database tanpa PostgreSQL, Drizzle ORM, atau Better Auth.

## Fitur Utama

- **Beranda & Absensi Kurir:** ringkasan shift hari ini, statistik personal, riwayat absensi, clock-in/clock-out dengan swafoto kamera (atau kartu verifikasi cadangan SVG) dan penandaan koordinat GPS.
- **Dashboard Owner:** kepatuhan SLA real-time, status shift aktif armada, ringkasan harian, editor konfigurasi SLA (`slaConfig`), dan peta vektor sebaran hingga 6 lokasi absensi terbaru.
- **Laporan & Ekspor:** filter tanggal/kurir/aktivitas, estimasi biaya shift, unduh CSV dari server (`/api/kurir/export/csv`), dan cetak PDF bebas navigasi (`.no-print`).
- **Autentikasi & RBAC RTDB:** login memakai email, nomor HP, atau ID karyawan (plus pintasan akun demo), verifikasi `node:crypto` `scrypt` + `timingSafeEqual`, cookie sesi `HttpOnly`, dan kontrol akses berbasis peran `kurir` vs `owner` (`src/lib/permissions.ts`).

## Mulai Cepat

Prasyarat: **Node.js `>=22.12.0`**.

```sh
npm run setup
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000). Secara default (tanpa URL Firebase cloud), KurirTracker memakai penyimpanan lokal JSON terisolasi (`.data/rtdb-local.json`) yang meniru struktur node RTDB lengkap dengan data demo awal.

### Menjalankan dengan Firebase RTDB Emulator

```sh
npm run emulators
```

Lalu atur di `.env.local`:

```dotenv
KURIR_STORAGE_MODE="emulator"
FIREBASE_DATABASE_EMULATOR_HOST="127.0.0.1:9000"
```

### Menghubungkan ke Firebase Realtime Database Cloud

Salin `.env.example` ke `.env.local` dan isi konfigurasi proyek Firebase Anda:

```dotenv
KURIR_STORAGE_MODE="firebase"
FIREBASE_RTDB_URL="https://nama-project-default-rtdb.asia-southeast1.firebasedatabase.app"
FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
```

Jangan pernah men-commit `.env.local` atau file `serviceAccountKey.json`.

## Perintah Utama

| Perintah                 | Fungsi                                                                         |
| ------------------------ | ------------------------------------------------------------------------------ |
| `npm run setup`          | Install dependensi, siapkan `.env.local` default, dan jalankan `doctor`        |
| `npm run dev`            | Jalankan persiapan lingkungan (`predev`) dan server pengembangan Next.js       |
| `npm run emulators`      | Jalankan Firebase RTDB Emulator lokal (port `9000` + UI `4000`)                |
| `npm run doctor`         | Cek Node.js, `firebase.json`, `database.rules.json`, mode RTDB, dan kebersihan |
| `npm run lint`           | Jalankan ESLint                                                                |
| `npm run typecheck`      | Jalankan `next typegen && tsc --noEmit`                                        |
| `npm test`               | Jalankan unit & integration tests dengan RTDB lokal terisolasi sementara       |
| `npm run check`          | Jalankan `lint`, `typecheck`, dan `npm test`                                   |
| `npm run build`          | Build produksi Next.js App Router (mode server dengan `/api/kurir/*`)          |
| `npm run build:export`   | Build static export (`NEXT_STATIC_EXPORT=1`) ke folder `out/`                  |
| `npm start`              | Jalankan server produksi Next.js                                               |
| `npm run test:e2e`       | Jalankan Playwright E2E di port `3101` dengan RTDB lokal terisolasi sementara  |
| `npm run format`         | Format kode dan dokumentasi dengan Prettier                                    |
| `npm run create:variant` | Salin fondasi KurirTracker ke folder turunan baru                              |

## Arsitektur & Dokumentasi

- [Arsitektur sistem & struktur RTDB](docs/architecture.md)
- [Standar backend, RBAC & kontrak API `/api/kurir/*`](docs/backend.md)
- [Pengembangan lokal & Firebase RTDB Emulator](docs/local-development.md)
- [Deployment produksi & Docker standalone](docs/deployment.md)
- [Membuat proyek turunan](docs/derivatives.md)
- [Alur kerja AI editor & Context7](docs/ai-workflow.md)

MIT. Lihat [LICENSE](LICENSE) dan [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
