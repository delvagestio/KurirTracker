import type { LocationVerificationStatus } from "@/types/kurir";
import type {
  CheckpointPurpose,
  CourierCheckpoint,
  CourierWorkLocation,
} from "@/types/courier-settings";

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Menghitung jarak Haversine antara dua koordinat GPS dalam meter.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

export interface LocationVerificationResult {
  locationStatus: LocationVerificationStatus;
  checkpointId: string | null;
  checkpointName: string | null;
  distanceMeters: number | null;
  checkpointRadiusMeters: number | null;
  reason: string;
}

/**
 * Memverifikasi koordinat absensi kurir terhadap daftar checkpoint aktif.
 * Tidak pernah memblokir absensi — hanya menghasilkan status verifikasi untuk tinjauan owner.
 */
export function verifyAttendanceLocation(params: {
  lat: number;
  lng: number;
  accuracy: number;
  purpose: Exclude<CheckpointPurpose, "both">;
  checkpoints: CourierCheckpoint[];
  workLocation?: CourierWorkLocation | null;
  allArea?: boolean;
  locationUnavailable?: boolean;
}): LocationVerificationResult {
  if (params.allArea) {
    return {
      locationStatus: "unconfigured",
      checkpointId: "all-area",
      checkpointName: "All Area",
      distanceMeters: null,
      checkpointRadiusMeters: null,
      reason:
        "All Area aktif — kurir dapat absen di mana saja tanpa batas radius lokasi.",
    };
  }

  const activeCheckpoints: CourierCheckpoint[] = params.checkpoints.filter(
    (cp) =>
      cp.active && (cp.purpose === "both" || cp.purpose === params.purpose),
  );

  // Fallback ke lokasi kerja utama jika belum ada checkpoint khusus
  if (activeCheckpoints.length === 0 && params.workLocation) {
    activeCheckpoints.push({
      id: "work_location",
      name: params.workLocation.name,
      lat: params.workLocation.lat,
      lng: params.workLocation.lng,
      radiusMeters: params.workLocation.radiusMeters,
      purpose: "both",
      active: true,
    });
  }

  if (activeCheckpoints.length === 0) {
    return {
      locationStatus: "unconfigured",
      checkpointId: null,
      checkpointName: null,
      distanceMeters: null,
      checkpointRadiusMeters: null,
      reason: "Kurir belum memiliki lokasi kerja atau checkpoint aktif untuk aksi ini.",
    };
  }

  if (params.locationUnavailable) {
    const primary = activeCheckpoints[0];
    return {
      locationStatus: "location_unavailable",
      checkpointId: primary.id,
      checkpointName: primary.name,
      distanceMeters: null,
      checkpointRadiusMeters: primary.radiusMeters,
      reason: "GPS perangkat tidak dapat dibaca saat absensi dicatat.",
    };
  }

  let nearest = activeCheckpoints[0];
  let minDistance = haversineDistanceMeters(
    params.lat,
    params.lng,
    nearest.lat,
    nearest.lng,
  );

  for (let i = 1; i < activeCheckpoints.length; i += 1) {
    const cp = activeCheckpoints[i];
    const dist = haversineDistanceMeters(
      params.lat,
      params.lng,
      cp.lat,
      cp.lng,
    );
    if (dist < minDistance) {
      minDistance = dist;
      nearest = cp;
    }
  }

  const maxAcceptableAccuracy = Math.max(nearest.radiusMeters * 3, 500);

  if (!Number.isFinite(params.accuracy) || params.accuracy > maxAcceptableAccuracy) {
    return {
      locationStatus: "location_unavailable",
      checkpointId: nearest.id,
      checkpointName: nearest.name,
      distanceMeters: minDistance,
      checkpointRadiusMeters: nearest.radiusMeters,
      reason: `Akurasi GPS (±${Math.round(params.accuracy)}m) terlalu kasar (batas maks ${maxAcceptableAccuracy}m).`,
    };
  }

  if (minDistance <= nearest.radiusMeters) {
    return {
      locationStatus: "valid",
      checkpointId: nearest.id,
      checkpointName: nearest.name,
      distanceMeters: minDistance,
      checkpointRadiusMeters: nearest.radiusMeters,
      reason: `Berada dalam radius ${nearest.name} (${minDistance}m / ${nearest.radiusMeters}m).`,
    };
  }

  if (params.accuracy > nearest.radiusMeters) {
    return {
      locationStatus: "location_unavailable",
      checkpointId: nearest.id,
      checkpointName: nearest.name,
      distanceMeters: minDistance,
      checkpointRadiusMeters: nearest.radiusMeters,
      reason: `Akurasi GPS (±${Math.round(params.accuracy)}m) lebih kasar daripada radius checkpoint (${nearest.radiusMeters}m).`,
    };
  }

  return {
    locationStatus: "outside_radius",
    checkpointId: nearest.id,
    checkpointName: nearest.name,
    distanceMeters: minDistance,
    checkpointRadiusMeters: nearest.radiusMeters,
    reason: `Berada di luar radius ${nearest.name} (${minDistance}m > ${nearest.radiusMeters}m).`,
  };
}
