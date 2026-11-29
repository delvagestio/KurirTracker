import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function makeAvatarSvg(initials, bgHex) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" fill="${bgHex}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-size="56" font-weight="700">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function makeSelfieBadgeSvg(name, label, timeStr, bgHex) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240"><rect width="320" height="240" fill="#0F172A"/><circle cx="160" cy="86" r="36" fill="${bgHex}"/><path d="M96 196c0-35 29-60 64-60s64 25 64 60" fill="${bgHex}" opacity="0.85"/><rect x="12" y="12" width="110" height="26" rx="6" fill="${bgHex}"/><text x="22" y="29" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-size="12" font-weight="700">${label}</text><rect x="12" y="200" width="296" height="28" rx="6" fill="#1E293B"/><text x="22" y="218" fill="#F8FAFC" font-family="monospace" font-size="11">${name} • ${timeStr}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function formatDateYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildSeedData() {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const todayStr = formatDateYmd(today);
  const yesterdayStr = formatDateYmd(yesterday);

  const users = [
    {
      id: 'usr-kurir-1',
      employeeId: 'KTR-2048',
      name: 'Budi Santoso',
      email: 'budi.santoso@kurirtrack.id',
      phone: '081234567890',
      password: 'password123',
      role: 'kurir',
      position: 'Kurir Express - Zona Jaksel',
      area: 'Jakarta Selatan (Hub Ampera)',
      joinDate: '2025-01-12',
      status: 'Aktif',
      vehicle: 'Motor - B 4821 SXT',
      avatarUrl: makeAvatarSvg('BS', '#0F766E'),
    },
    {
      id: 'usr-kurir-2',
      employeeId: 'KTR-2052',
      name: 'Rian Pratama',
      email: 'rian.pratama@kurirtrack.id',
      phone: '081298765432',
      password: 'password123',
      role: 'kurir',
      position: 'Kurir Sameday - Zona Tebet',
      area: 'Jakarta Selatan (Hub Tebet)',
      joinDate: '2025-03-04',
      status: 'Aktif',
      vehicle: 'Motor - B 3910 KLM',
      avatarUrl: makeAvatarSvg('RP', '#0369A1'),
    },
    {
      id: 'usr-kurir-3',
      employeeId: 'KTR-2039',
      name: 'Ahmad Fauzi',
      email: 'ahmad.fauzi@kurirtrack.id',
      phone: '081355667788',
      password: 'password123',
      role: 'kurir',
      position: 'Kurir Express - Zona Kebayoran',
      area: 'Jakarta Selatan (Hub Blok M)',
      joinDate: '2024-11-18',
      status: 'Aktif',
      vehicle: 'Motor - B 6120 TYZ',
      avatarUrl: makeAvatarSvg('AF', '#047857'),
    },
    {
      id: 'usr-owner-1',
      employeeId: 'OWN-0001',
      name: 'Hendra Wijaya',
      email: 'owner@kurirtrack.id',
      phone: '081122334455',
      password: 'password123',
      role: 'owner',
      position: 'Owner & Fleet Operations',
      area: 'DKI Jakarta (Head Office)',
      joinDate: '2024-01-05',
      status: 'Aktif',
      vehicle: '-',
      avatarUrl: makeAvatarSvg('HW', '#0F172A'),
    },
  ];

  const attendance = [
    {
      id: 'att-101',
      userId: 'usr-kurir-2',
      date: todayStr,
      clockInAt: `${todayStr}T08:02:14+07:00`,
      clockInLat: -6.224612,
      clockInLng: 106.85112,
      clockInAccuracy: 8,
      clockInAddress: 'Tebet Barat, Jakarta Selatan',
      clockInPhoto: makeSelfieBadgeSvg('Rian Pratama', 'CLOCK-IN', '08:02 WIB', '#0F766E'),
      clockOutAt: `${todayStr}T16:45:09+07:00`,
      clockOutLat: -6.23814,
      clockOutLng: 106.84231,
      clockOutAccuracy: 10,
      clockOutAddress: 'Pancoran, Jakarta Selatan',
      clockOutPhoto: makeSelfieBadgeSvg('Rian Pratama', 'CLOCK-OUT', '16:45 WIB', '#B45309'),
    },
    {
      id: 'att-102',
      userId: 'usr-kurir-3',
      date: todayStr,
      clockInAt: `${todayStr}T07:40:05+07:00`,
      clockInLat: -6.24418,
      clockInLng: 106.79825,
      clockInAccuracy: 6,
      clockInAddress: 'Kebayoran Baru, Jakarta Selatan',
      clockInPhoto: makeSelfieBadgeSvg('Ahmad Fauzi', 'CLOCK-IN', '07:40 WIB', '#0F766E'),
      clockOutAt: null,
      clockOutLat: null,
      clockOutLng: null,
      clockOutAccuracy: null,
      clockOutAddress: null,
      clockOutPhoto: null,
    },
    {
      id: 'att-103',
      userId: 'usr-kurir-1',
      date: yesterdayStr,
      clockInAt: `${yesterdayStr}T07:55:19+07:00`,
      clockInLat: -6.26152,
      clockInLng: 106.81064,
      clockInAccuracy: 7,
      clockInAddress: 'Kemang Raya, Jakarta Selatan',
      clockInPhoto: makeSelfieBadgeSvg('Budi Santoso', 'CLOCK-IN', '07:55 WIB', '#0F766E'),
      clockOutAt: `${yesterdayStr}T17:10:42+07:00`,
      clockOutLat: -6.26804,
      clockOutLng: 106.81508,
      clockOutAccuracy: 9,
      clockOutAddress: 'Ampera Raya, Jakarta Selatan',
      clockOutPhoto: makeSelfieBadgeSvg('Budi Santoso', 'CLOCK-OUT', '17:10 WIB', '#B45309'),
    },
    {
      id: 'att-104',
      userId: 'usr-kurir-2',
      date: yesterdayStr,
      clockInAt: `${yesterdayStr}T08:12:33+07:00`,
      clockInLat: -6.22972,
      clockInLng: 106.82951,
      clockInAccuracy: 11,
      clockInAddress: 'Kuningan Timur, Jakarta Selatan',
      clockInPhoto: makeSelfieBadgeSvg('Rian Pratama', 'CLOCK-IN', '08:12 WIB', '#0F766E'),
      clockOutAt: `${yesterdayStr}T16:58:11+07:00`,
      clockOutLat: -6.21462,
      clockOutLng: 106.84513,
      clockOutAccuracy: 8,
      clockOutAddress: 'Manggarai, Jakarta Selatan',
      clockOutPhoto: makeSelfieBadgeSvg('Rian Pratama', 'CLOCK-OUT', '16:58 WIB', '#B45309'),
    },
  ];

  return { users, attendance };
}

export function loadDb() {
  if (!fs.existsSync(DB_PATH)) {
    const seed = buildSeedData();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

export function saveDb(db) {
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function savePhotoDataUrl(dataUrl, prefix = 'selfie') {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!match) {
    return dataUrl;
  }
  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  const filename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
  return `/uploads/${filename}`;
}

export function getUploadsDir() {
  return UPLOADS_DIR;
}
