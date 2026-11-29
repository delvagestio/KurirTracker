# KurirTracker

Aplikasi fullstack operasional absensi dan pemantauan kurir berbasis web dengan desain *mobile-first*. KurirTracker memudahkan kurir melakukan **Clock-In / Clock-Out** lengkap dengan **foto selfie** dan **koordinat GPS**, serta membantu Owner memantau aktivitas armada secara *real-time* dan mengekspor laporan untuk kebutuhan *invoicing*.

---

## Fitur Utama

### Mode Kurir
- **Absensi Harian**: Jam digital *real-time* dan indikator status shift (`Belum Clock-In`, `Sedang Bertugas`, `Selesai Shift`).
- **Clock-In & Clock-Out dengan Selfie + GPS**:
  - Pengambilan foto selfie langsung melalui kamera perangkat.
  - Pengambilan koordinat GPS otomatis (*Geolocation API*) beserta pratinjau peta dan fallback area jika izin lokasi tidak tersedia.
- **Riwayat & Profil**: Melihat catatan absensi harian serta detail profil kurir (ID Karyawan, area, kendaraan).

### Mode Owner
- **Dashboard Monitoring**: Ringkasan jumlah kurir aktif, shift selesai, total jam kerja, filter per kurir/periode (`Per Hari`, `Per 2 Hari`, `Semua`), dan peta sebaran titik Clock-In / Clock-Out.
- **Export Data & Invoicing**:
  - Filter berdasarkan periode (`Per Hari`, `Per 2 Hari`, `Custom`), kurir, dan jenis aktivitas (`Clock-In` / `Clock-Out`).
  - Pratinjau foto selfie dan peta lokasi langsung dari halaman laporan.
  - **Export CSV** (dilengkapi UTF-8 BOM agar rapi saat dibuka di Microsoft Excel).
  - **Cetak / Print PDF** melalui tampilan cetak yang sudah dioptimalkan.

---

## Tech Stack

- **Frontend**: React 19, Vite 6, Tailwind CSS v4, Lucide React
- **Backend**: Node.js (ESM), Express 4, CORS
- **Penyimpanan Data**: JSON file-based database (`server/data/db.json`) & penyimpanan file gambar lokal (`server/uploads/`)

---

## Struktur Proyek

```text
KurirTracker/
├── client/                  # Frontend React + Vite
│   ├── src/
│   │   ├── components/      # Komponen UI (CameraSelfie, MapPreview)
│   │   ├── utils/           # Helper format tanggal & waktu
│   │   ├── views/           # Halaman (Login, CourierHome, ClockAction, OwnerDashboard, ExportReport, Profile)
│   │   ├── api.js           # Client API wrapper
│   │   ├── App.jsx          # Root komponen & navigasi berbasis role
│   │   └── main.jsx
│   ├── index.html
│   └── vite.config.js       # Konfigurasi Vite & proxy /api, /uploads ke port 3001
├── server/                  # Backend Express
│   ├── data/                # Database lokal (db.json, otomatis dibuat saat pertama jalan)
│   ├── uploads/             # Hasil upload foto selfie kurir
│   ├── db.js                # Loader, saver, & seed data awal
│   └── index.js             # REST API & static serving untuk produksi
├── dist/                    # Output build frontend (npm run build)
└── package.json
```

---

## Memulai (Getting Started)

### Prasyarat
- **Node.js** versi 18+ (disarankan Node.js 20+ untuk dukungan stabil `node --watch`)
- **npm**

### 1. Instalasi Dependensi

```bash
git clone <url-repository-anda>
cd KurirTracker
npm install
```

### 2. Menjalankan Mode Pengembangan (Development)

Jalankan backend (`http://localhost:3001`) dan frontend (`http://localhost:5173`) secara bersamaan:

```bash
npm run dev
```

Atau jalankan secara terpisah:
- Backend saja: `npm run dev:server`
- Frontend saja: `npm run dev:client`

> Vite sudah dikonfigurasi untuk mem-proxy request `/api` dan `/uploads` ke `http://localhost:3001`.

### 3. Build & Menjalankan Mode Produksi

```bash
npm run build
npm start
```

Server Express akan berjalan di `http://localhost:3001` (atau sesuai `process.env.PORT`) dan otomatis melayani hasil build dari folder `dist/`.

---

## Akun Demo

Saat pertama kali dijalankan, `server/db.js` akan membuat data awal (*seed*) di `server/data/db.json`. Anda dapat masuk menggunakan **Email**, **Nomor HP**, atau **ID Karyawan** berikut (atau klik tombol quick-fill di halaman login):

| Role | Nama | Email | No. HP | ID Karyawan | Kata Sandi |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Owner** | Hendra Wijaya | `owner@kurirtrack.id` | `081122334455` | `OWN-0001` | `password123` |
| **Kurir** | Budi Santoso | `budi.santoso@kurirtrack.id` | `081234567890` | `KTR-2048` | `password123` |
| **Kurir** | Rian Pratama | `rian.pratama@kurirtrack.id` | `081298765432` | `KTR-2052` | `password123` |
| **Kurir** | Ahmad Fauzi | `ahmad.fauzi@kurirtrack.id` | `081355667788` | `KTR-2039` | `password123` |

---

## Ringkasan API Endpoint

Semua endpoint (kecuali `/api/health` dan `/api/auth/login`) memerlukan header `Authorization: Bearer <token>`.

| Method | Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Publik | Cek status server |
| `POST` | `/api/auth/login` | Publik | Login dengan Email / No. HP / ID Karyawan & kata sandi |
| `POST` | `/api/auth/logout` | Terautentikasi | Menghapus token sesi aktif |
| `GET` | `/api/auth/me` | Terautentikasi | Mengambil profil pengguna yang sedang login |
| `GET` | `/api/couriers` | Owner | Mengambil daftar semua akun kurir |
| `GET` | `/api/attendance` | Terautentikasi | Mengambil riwayat absensi (filter: `courierId`, `startDate`, `endDate`, `activity`) |
| `POST` | `/api/attendance/clock-in` | Terautentikasi | Mencatat Clock-In (foto selfie `photoDataUrl`, `lat`, `lng`, `accuracy`, `addressLabel`) |
| `POST` | `/api/attendance/clock-out` | Terautentikasi | Mencatat Clock-Out untuk shift aktif |
| `GET` | `/api/export/csv` | Terautentikasi | Mengunduh rekap absensi dalam format CSV |

---

## Catatan Pengembangan

- **Sesi Autentikasi**: Token sesi disimpan di memori server (`Map`) dan `localStorage` browser (`kurirtrack_token`). Jika server di-restart, pengguna perlu login ulang.
- **Database & Uploads**: Pastikan folder `server/data/db.json` dan `server/uploads/` diabaikan di `.gitignore` jika Anda tidak ingin menyertakan data lokal atau foto uji coba ke repository GitHub.
