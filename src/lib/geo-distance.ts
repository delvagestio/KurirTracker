export const WIB_TIMEZONE = "Asia/Jakarta";
export const OSRM_PUBLIC_BASE_URL = "https://router.project-osrm.org";

export type DistanceCalculationMethod = "road" | "haversine";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface SegmentDistanceResult {
  distanceMeters: number;
  method: DistanceCalculationMethod;
  durationSeconds?: number | null;
}

/**
 * Format angka koordinat secara aman tanpa pernah throw pada null/undefined/NaN.
 */
export function formatCoord(
  value: number | null | undefined,
  digits = 5,
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return value.toFixed(digits);
}

/**
 * Format pasangan lat, lng secara aman. Mengembalikan "-" jika salah satu tidak valid.
 */
export function formatCoordPair(
  lat: number | null | undefined,
  lng: number | null | undefined,
  digits = 5,
): string {
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return "-";
  }
  return `${lat.toFixed(digits)}, ${lng.toFixed(digits)}`;
}

/**
 * Format jarak meter menjadi label mudah dibaca (meter atau kilometer).
 */
export function formatDistanceMeters(
  meters: number | null | undefined,
): string {
  if (typeof meters !== "number" || !Number.isFinite(meters) || meters < 0) {
    return "0 m";
  }
  const rounded = Math.round(meters);
  if (rounded < 1000) {
    return `${rounded} m`;
  }
  return `${(rounded / 1000).toFixed(2)} km`;
}

export function formatDistanceKm(meters: number | null | undefined): string {
  if (typeof meters !== "number" || !Number.isFinite(meters) || meters <= 0) {
    return "0.00";
  }
  return (meters / 1000).toFixed(2);
}

/**
 * Tanggal YYYY-MM-DD konsisten pada zona waktu WIB (Asia/Jakarta).
 */
export function getWibDateYmd(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: WIB_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value || "1970";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";
  return `${year}-${month}-${day}`;
}

export function getWibDaysAgoYmd(days: number, from: Date = new Date()): string {
  const dt = new Date(from.getTime() - days * 86_400_000);
  return getWibDateYmd(dt);
}

/**
 * Menentukan apakah sebuah shift relevan untuk tanggal WIB tertentu
 * (dimulai pada tanggal tersebut ATAU selesai Clock-Out pada tanggal tersebut untuk shift lintas tengah malam).
 */
export function isShiftOnWibDate(
  record: { date?: string | null; clockOutAt?: string | null },
  targetYmd: string,
): boolean {
  if (!targetYmd) return false;
  if (record.date === targetYmd) return true;
  if (record.clockOutAt) {
    const dt = new Date(record.clockOutAt);
    if (!Number.isNaN(dt.getTime()) && getWibDateYmd(dt) === targetYmd) {
      return true;
    }
  }
  return false;
}

/**
 * Menentukan apakah sebuah shift masih aktif/terbuka pada tanggal WIB target.
 * Shift hari sebelumnya yang belum Clock-Out tidak lagi dianggap aktif pada hari baru.
 */
export function isActiveOpenShiftOnWibDate(
  record: { date?: string | null; clockOutAt?: string | null } | null | undefined,
  targetYmd: string,
): boolean {
  if (!record || !targetYmd) return false;
  return !record.clockOutAt && record.date === targetYmd;
}

/**
 * Menghitung milidetik menuju pergantian hari berikutnya pukul 00:00:00 WIB (UTC+7, tanpa DST).
 */
export function getMsUntilNextWibMidnight(from: Date = new Date()): number {
  const WIB_OFFSET_MS = 7 * 3_600_000;
  const DAY_MS = 86_400_000;
  const wibMs = from.getTime() + WIB_OFFSET_MS;
  const remainder = ((wibMs % DAY_MS) + DAY_MS) % DAY_MS;
  const msUntilMidnight = DAY_MS - remainder;
  return msUntilMidnight > 0 ? msUntilMidnight : DAY_MS;
}

/**
 * Menentukan kepemilikan checkpoint terhadap sebuah shift secara akurat.
 * Jika `attendanceId` tersedia, pencocokan wajib eksak berdasarkan `attendanceId`
 * agar tidak bocor antar-shift di hari yang sama.
 */
export function checkpointBelongsToShift(
  cp: {
    attendanceId?: string | null;
    shiftId?: string | null;
    date?: string | null;
  },
  shift: {
    id: string;
    shiftId?: string | null;
    date?: string | null;
  },
): boolean {
  if (cp.attendanceId) {
    return cp.attendanceId === shift.id;
  }
  return Boolean(
    cp.shiftId &&
      shift.shiftId &&
      cp.shiftId === shift.shiftId &&
      cp.date === shift.date,
  );
}

/**
 * Jarak garis lurus (Haversine) dalam meter bulat.
 */
export function computeHaversineMeters(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  if (
    !Number.isFinite(fromLat) ||
    !Number.isFinite(fromLng) ||
    !Number.isFinite(toLat) ||
    !Number.isFinite(toLng)
  ) {
    return 0;
  }
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(toLat - fromLat);
  const dLng = toRad(toLng - fromLng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(fromLat)) *
      Math.cos(toRad(toLat)) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function shouldSkipOsrmNetwork(): boolean {
  if (typeof process !== "undefined" && process.env) {
    if (process.env.KURIR_DISABLE_OSRM === "1" || process.env.KURIR_TEST_RUN) {
      return true;
    }
  }
  return false;
}

/**
 * Hitung jarak tempuh segmen menggunakan rute jalan raya OSRM publik (tanpa API key),
 * dengan fallback otomatis ke Haversine GPS jika offline, timeout, atau error.
 */
export async function calculateSegmentDistance(
  from: GeoPoint,
  to: GeoPoint,
  options: {
    timeoutMs?: number;
    skipOsrm?: boolean;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<SegmentDistanceResult> {
  const haversineMeters = computeHaversineMeters(
    from.lat,
    from.lng,
    to.lat,
    to.lng,
  );

  // Jika kedua titik sangat dekat (< 15m) atau OSRM dinonaktifkan (mode tes), langsung gunakan Haversine
  if (
    haversineMeters < 15 ||
    options.skipOsrm ||
    (!options.fetchImpl && shouldSkipOsrmNetwork())
  ) {
    return {
      distanceMeters: haversineMeters,
      method: "haversine",
      durationSeconds: null,
    };
  }

  const fetchFn =
    options.fetchImpl ?? (typeof fetch === "function" ? fetch : null);
  if (!fetchFn) {
    return {
      distanceMeters: haversineMeters,
      method: "haversine",
      durationSeconds: null,
    };
  }

  const timeoutMs = options.timeoutMs ?? 2500;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${OSRM_PUBLIC_BASE_URL}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`;
    const res = await fetchFn(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return {
        distanceMeters: haversineMeters,
        method: "haversine",
        durationSeconds: null,
      };
    }

    const json = (await res.json()) as {
      code?: string;
      routes?: Array<{ distance?: number; duration?: number }>;
    };
    const route = json?.routes?.[0];
    if (
      json?.code === "Ok" &&
      route &&
      typeof route.distance === "number" &&
      Number.isFinite(route.distance) &&
      route.distance >= 0
    ) {
      return {
        distanceMeters: Math.round(route.distance),
        method: "road",
        durationSeconds:
          typeof route.duration === "number" && Number.isFinite(route.duration)
            ? Math.round(route.duration)
            : null,
      };
    }
  } catch {
    // Offline, timeout, atau CORS — fallback otomatis ke Haversine
  } finally {
    clearTimeout(timer);
  }

  return {
    distanceMeters: haversineMeters,
    method: "haversine",
    durationSeconds: null,
  };
}
