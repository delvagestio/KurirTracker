import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadDb, saveDb, savePhotoDataUrl, getUploadsDir } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use('/uploads', express.static(getUploadsDir()));

// In-memory session tokens (for local dev/demo persistence)
const sessions = new Map();

function sanitizeUser(user) {
  if (!user) return null;
  const { password: _, ...safe } = user;
  return safe;
}

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : req.query.token;
  if (!token || !sessions.has(token)) {
    return res.status(401).json({ error: 'Sesi berakhir atau belum login. Silakan masuk kembali.' });
  }
  const db = loadDb();
  const userId = sessions.get(token);
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    return res.status(401).json({ error: 'Akun tidak ditemukan.' });
  }
  req.user = user;
  next();
}

function getTodayYmd() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computeDurationHours(clockInAt, clockOutAt) {
  if (!clockInAt || !clockOutAt) return null;
  const diffMs = new Date(clockOutAt).getTime() - new Date(clockInAt).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return null;
  return Number((diffMs / 3600000).toFixed(2));
}

function enrichRecord(record, users) {
  const courier = users.find((u) => u.id === record.userId);
  return {
    ...record,
    courierName: courier?.name || 'Unknown',
    employeeId: courier?.employeeId || '-',
    position: courier?.position || '-',
    avatarUrl: courier?.avatarUrl || null,
    durationHours: computeDurationHours(record.clockInAt, record.clockOutAt),
    status: record.clockOutAt ? 'Selesai Shift' : 'Sedang Bertugas',
  };
}

function filterAttendance(db, query, requester) {
  let rows = db.attendance.slice();
  if (requester.role === 'kurir') {
    rows = rows.filter((r) => r.userId === requester.id);
  } else if (query.courierId && query.courierId !== 'all') {
    rows = rows.filter((r) => r.userId === query.courierId);
  }

  if (query.startDate) {
    rows = rows.filter((r) => r.date >= query.startDate);
  }
  if (query.endDate) {
    rows = rows.filter((r) => r.date <= query.endDate);
  }

  if (query.activity === 'clock_in') {
    rows = rows.filter((r) => Boolean(r.clockInAt) && !r.clockOutAt);
  } else if (query.activity === 'clock_out') {
    rows = rows.filter((r) => Boolean(r.clockOutAt));
  }

  rows.sort((a, b) => new Date(b.clockInAt).getTime() - new Date(a.clockInAt).getTime());
  return rows.map((r) => enrichRecord(r, db.users));
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'KurirTrack API' });
});

app.post('/api/auth/login', (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) {
    return res.status(400).json({ error: 'Nomor HP/Email dan kata sandi wajib diisi.' });
  }
  const normalized = String(identifier).trim().toLowerCase().replace(/[\s-]/g, '');
  const db = loadDb();
  const user = db.users.find(
    (u) =>
      u.email.toLowerCase() === normalized ||
      u.phone.replace(/[\s-]/g, '') === normalized ||
      u.employeeId.toLowerCase() === normalized
  );
  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'Nomor HP/Email atau kata sandi salah.' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, user.id);
  res.json({ token, user: sanitizeUser(user) });
});

app.post('/api/auth/logout', authenticate, (req, res) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (token) sessions.delete(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', authenticate, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

app.get('/api/couriers', authenticate, (req, res) => {
  if (req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Akses hanya untuk Owner.' });
  }
  const db = loadDb();
  const couriers = db.users.filter((u) => u.role === 'kurir').map(sanitizeUser);
  res.json({ couriers });
});

app.get('/api/attendance', authenticate, (req, res) => {
  const db = loadDb();
  const records = filterAttendance(db, req.query, req.user);
  res.json({ records });
});

app.post('/api/attendance/clock-in', authenticate, (req, res) => {
  const { photoDataUrl, lat, lng, accuracy, addressLabel } = req.body || {};
  if (!photoDataUrl) {
    return res.status(400).json({ error: 'Foto selfie wajib diambil sebelum Clock-In.' });
  }
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return res.status(400).json({ error: 'Koordinat GPS (Latitude & Longitude) wajib tersedia.' });
  }

  const db = loadDb();
  const todayStr = getTodayYmd();
  const openShift = db.attendance.find(
    (r) => r.userId === req.user.id && r.date === todayStr && !r.clockOutAt
  );
  if (openShift) {
    return res.status(409).json({ error: 'Anda sudah Clock-In hari ini dan belum Clock-Out.' });
  }

  const photoPath = savePhotoDataUrl(photoDataUrl, `in-${req.user.employeeId}`);
  const record = {
    id: `att-${Date.now()}`,
    userId: req.user.id,
    date: todayStr,
    clockInAt: new Date().toISOString(),
    clockInLat: Number(lat.toFixed(6)),
    clockInLng: Number(lng.toFixed(6)),
    clockInAccuracy: accuracy ? Math.round(accuracy) : 10,
    clockInAddress: addressLabel || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    clockInPhoto: photoPath,
    clockOutAt: null,
    clockOutLat: null,
    clockOutLng: null,
    clockOutAccuracy: null,
    clockOutAddress: null,
    clockOutPhoto: null,
  };

  db.attendance.push(record);
  saveDb(db);
  res.status(201).json({ record: enrichRecord(record, db.users) });
});

app.post('/api/attendance/clock-out', authenticate, (req, res) => {
  const { photoDataUrl, lat, lng, accuracy, addressLabel } = req.body || {};
  if (!photoDataUrl) {
    return res.status(400).json({ error: 'Foto selfie wajib diambil sebelum Clock-Out.' });
  }
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return res.status(400).json({ error: 'Koordinat GPS (Latitude & Longitude) wajib tersedia.' });
  }

  const db = loadDb();
  const openShift = db.attendance
    .slice()
    .reverse()
    .find((r) => r.userId === req.user.id && !r.clockOutAt);

  if (!openShift) {
    return res.status(400).json({ error: 'Tidak ada sesi Clock-In aktif. Silakan Clock-In terlebih dahulu.' });
  }

  const photoPath = savePhotoDataUrl(photoDataUrl, `out-${req.user.employeeId}`);
  openShift.clockOutAt = new Date().toISOString();
  openShift.clockOutLat = Number(lat.toFixed(6));
  openShift.clockOutLng = Number(lng.toFixed(6));
  openShift.clockOutAccuracy = accuracy ? Math.round(accuracy) : 10;
  openShift.clockOutAddress = addressLabel || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  openShift.clockOutPhoto = photoPath;

  saveDb(db);
  res.json({ record: enrichRecord(openShift, db.users) });
});

function csvEscape(val) {
  const str = val == null ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

app.get('/api/export/csv', authenticate, (req, res) => {
  const db = loadDb();
  const records = filterAttendance(db, req.query, req.user);
  const baseUrl = `${req.protocol}://${req.get('host')}`;

  const headers = [
    'Tanggal',
    'ID Kurir',
    'Nama Kurir',
    'Posisi',
    'Clock-In Timestamp',
    'Clock-In Latitude',
    'Clock-In Longitude',
    'Clock-In Lokasi',
    'Foto Clock-In',
    'Clock-Out Timestamp',
    'Clock-Out Latitude',
    'Clock-Out Longitude',
    'Clock-Out Lokasi',
    'Foto Clock-Out',
    'Durasi (Jam)',
    'Status',
  ];

  const lines = [headers.map(csvEscape).join(',')];
  for (const r of records) {
    const inPhoto = r.clockInPhoto?.startsWith('/uploads/') ? `${baseUrl}${r.clockInPhoto}` : (r.clockInPhoto ? 'Embedded SVG/Image' : '');
    const outPhoto = r.clockOutPhoto?.startsWith('/uploads/') ? `${baseUrl}${r.clockOutPhoto}` : (r.clockOutPhoto ? 'Embedded SVG/Image' : '');
    lines.push(
      [
        r.date,
        r.employeeId,
        r.courierName,
        r.position,
        r.clockInAt || '',
        r.clockInLat ?? '',
        r.clockInLng ?? '',
        r.clockInAddress || '',
        inPhoto,
        r.clockOutAt || '',
        r.clockOutLat ?? '',
        r.clockOutLng ?? '',
        r.clockOutAddress || '',
        outPhoto,
        r.durationHours ?? '',
        r.status,
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  const filename = `kurirtrack-invoice-${req.query.startDate || 'all'}-to-${req.query.endDate || 'all'}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  // UTF-8 BOM so Excel opens Indonesian characters & columns cleanly
  res.send('\uFEFF' + lines.join('\r\n'));
});

// Serve built client in production
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`KurirTrack server running on http://localhost:${PORT}`);
});
