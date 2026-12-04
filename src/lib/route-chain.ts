import {
  calculateSegmentDistance,
  type GeoPoint,
  type SegmentDistanceResult,
} from "@/lib/geo-distance";
import type {
  AttendanceRecord,
  CheckpointLogRecord,
  RouteLegSummary,
} from "@/types/kurir";

export type DistanceCalculator = (
  from: GeoPoint,
  to: GeoPoint,
) => Promise<SegmentDistanceResult>;

export function sortShiftCheckpoints(
  logs: CheckpointLogRecord[],
): CheckpointLogRecord[] {
  return [...logs].sort((a, b) => {
    const seqDiff = (a.sequence ?? 0) - (b.sequence ?? 0);
    if (seqDiff !== 0) return seqDiff;
    return a.waktu.localeCompare(b.waktu);
  });
}

function buildClockInOriginLeg(shift: AttendanceRecord): RouteLegSummary {
  return {
    type: "clock_in",
    sequence: 0,
    checkpointLogId: null,
    label: shift.clockInAddress || "Titik Clock-In",
    time: shift.clockInAt,
    lat: shift.clockInLat,
    lng: shift.clockInLng,
    distanceFromPrevMeters: 0,
    cumulativeDistanceMeters: 0,
    distanceMethod: "origin",
  };
}

function checkpointToRouteLeg(
  cp: CheckpointLogRecord,
  fallbackSequence: number,
): RouteLegSummary {
  return {
    type: "checkpoint",
    sequence: cp.sequence ?? fallbackSequence,
    checkpointLogId: cp.id,
    label: cp.locationLabel,
    time: cp.waktu,
    lat: cp.lat,
    lng: cp.lng,
    distanceFromPrevMeters: cp.distanceFromPrevMeters ?? 0,
    cumulativeDistanceMeters: cp.cumulativeDistanceMeters ?? 0,
    distanceMethod: cp.distanceMethod ?? "haversine",
  };
}

function resolveBaseLegsBeforeClockOut(
  shift: AttendanceRecord,
  orderedCheckpoints: CheckpointLogRecord[],
): RouteLegSummary[] {
  if (shift.routeLegs && shift.routeLegs.length > 0) {
    return shift.routeLegs.filter((leg) => leg.type !== "clock_out");
  }
  return [
    buildClockInOriginLeg(shift),
    ...orderedCheckpoints.map((cp, idx) => checkpointToRouteLeg(cp, idx + 1)),
  ];
}

export interface AppendCheckpointParams {
  openShift: AttendanceRecord;
  existingCheckpoints: CheckpointLogRecord[];
  checkpoint: {
    id: string;
    userId: string;
    courierName: string;
    employeeId: string;
    lat: number;
    lng: number;
    accuracy: number;
    locationLabel: string;
    note: string | null;
    photoDataUrl: string;
    nowIso: string;
    date: string;
  };
  calculateDistance?: DistanceCalculator;
}

export async function appendCheckpointToRoute(
  params: AppendCheckpointParams,
): Promise<{
  record: CheckpointLogRecord;
  routeLegs: RouteLegSummary[];
  checkpointCount: number;
  totalDistanceMeters: number;
  updatedAttendance: AttendanceRecord;
}> {
  const { openShift, checkpoint } = params;
  const calc = params.calculateDistance ?? calculateSegmentDistance;
  const ordered = sortShiftCheckpoints(params.existingCheckpoints);

  const lastCp = ordered[ordered.length - 1] ?? null;
  const sequence = ordered.length + 1;
  const prevLat = lastCp ? lastCp.lat : openShift.clockInLat;
  const prevLng = lastCp ? lastCp.lng : openShift.clockInLng;
  const prevLabel = lastCp
    ? lastCp.locationLabel
    : openShift.clockInAddress || "Titik Clock-In";
  const prevCumulative = lastCp ? (lastCp.cumulativeDistanceMeters ?? 0) : 0;

  const seg = await calc(
    { lat: prevLat, lng: prevLng },
    { lat: checkpoint.lat, lng: checkpoint.lng },
  );
  const cumulativeDistanceMeters = prevCumulative + seg.distanceMeters;

  const record: CheckpointLogRecord = {
    id: checkpoint.id,
    userId: checkpoint.userId,
    courierName: checkpoint.courierName,
    employeeId: checkpoint.employeeId,
    attendanceId: openShift.id,
    shiftId: openShift.shiftId,
    sequence,
    date: checkpoint.date,
    tanggal: checkpoint.date,
    waktu: checkpoint.nowIso,
    lat: checkpoint.lat,
    lng: checkpoint.lng,
    accuracy: checkpoint.accuracy,
    locationLabel: checkpoint.locationLabel,
    note: checkpoint.note,
    photoDataUrl: checkpoint.photoDataUrl,
    prevLat,
    prevLng,
    prevLabel,
    distanceFromPrevMeters: seg.distanceMeters,
    cumulativeDistanceMeters,
    distanceMethod: seg.method,
    createdAt: checkpoint.nowIso,
  };

  const baseLegs = resolveBaseLegsBeforeClockOut(openShift, ordered);
  const routeLegs: RouteLegSummary[] = [
    ...baseLegs,
    checkpointToRouteLeg(record, sequence),
  ];

  const updatedAttendance: AttendanceRecord = {
    ...openShift,
    checkpointCount: sequence,
    totalDistanceMeters: cumulativeDistanceMeters,
    routeLegs,
  };

  return {
    record,
    routeLegs,
    checkpointCount: sequence,
    totalDistanceMeters: cumulativeDistanceMeters,
    updatedAttendance,
  };
}

export interface CloseRouteWithClockOutParams {
  openShift: AttendanceRecord;
  shiftCheckpoints: CheckpointLogRecord[];
  clockOut: {
    lat: number;
    lng: number;
    address: string;
    nowIso: string;
  };
  calculateDistance?: DistanceCalculator;
}

export async function closeRouteWithClockOut(
  params: CloseRouteWithClockOutParams,
): Promise<{
  checkpointCount: number;
  returnLegDistanceMeters: number;
  returnLegMethod: "road" | "haversine";
  totalDistanceMeters: number;
  routeLegs: RouteLegSummary[];
}> {
  const { openShift, clockOut } = params;
  const calc = params.calculateDistance ?? calculateSegmentDistance;
  const ordered = sortShiftCheckpoints(params.shiftCheckpoints);

  const lastCp = ordered[ordered.length - 1] ?? null;
  const prevLat = lastCp ? lastCp.lat : openShift.clockInLat;
  const prevLng = lastCp ? lastCp.lng : openShift.clockInLng;
  const prevCumulative = lastCp
    ? (lastCp.cumulativeDistanceMeters ?? openShift.totalDistanceMeters ?? 0)
    : 0;

  const returnLeg = await calc(
    { lat: prevLat, lng: prevLng },
    { lat: clockOut.lat, lng: clockOut.lng },
  );
  const totalDistanceMeters = prevCumulative + returnLeg.distanceMeters;

  const baseLegs = resolveBaseLegsBeforeClockOut(openShift, ordered);
  const routeLegs: RouteLegSummary[] = [
    ...baseLegs,
    {
      type: "clock_out",
      sequence: ordered.length + 1,
      checkpointLogId: null,
      label: clockOut.address,
      time: clockOut.nowIso,
      lat: clockOut.lat,
      lng: clockOut.lng,
      distanceFromPrevMeters: returnLeg.distanceMeters,
      cumulativeDistanceMeters: totalDistanceMeters,
      distanceMethod: returnLeg.method,
    },
  ];

  return {
    checkpointCount: ordered.length,
    returnLegDistanceMeters: returnLeg.distanceMeters,
    returnLegMethod: returnLeg.method,
    totalDistanceMeters,
    routeLegs,
  };
}

export interface RebuildRouteParams {
  shift: AttendanceRecord;
  originalCheckpoints: CheckpointLogRecord[];
  deletedCheckpointId: string;
  calculateDistance?: DistanceCalculator;
}

export async function rebuildRouteAfterCheckpointChange(
  params: RebuildRouteParams,
): Promise<{
  updatedShift: AttendanceRecord;
  changedCheckpoints: CheckpointLogRecord[];
  rebuiltCheckpoints: CheckpointLogRecord[];
  lastRemaining: CheckpointLogRecord | null;
}> {
  const { shift, deletedCheckpointId } = params;
  const calc = params.calculateDistance ?? calculateSegmentDistance;
  const orderedOriginal = sortShiftCheckpoints(params.originalCheckpoints);
  const originalLastCpId =
    orderedOriginal[orderedOriginal.length - 1]?.id ?? null;
  const remaining = orderedOriginal.filter(
    (cp) => cp.id !== deletedCheckpointId,
  );

  let prevLat = shift.clockInLat;
  let prevLng = shift.clockInLng;
  let prevLabel = shift.clockInAddress || "Titik Clock-In";
  let cumulativeDistance = 0;

  const rebuiltCheckpoints: CheckpointLogRecord[] = [];
  const changedCheckpoints: CheckpointLogRecord[] = [];

  for (let i = 0; i < remaining.length; i++) {
    const cp = remaining[i];
    const nextSeq = i + 1;
    const predecessorSame =
      cp.prevLat != null &&
      cp.prevLng != null &&
      Math.abs(cp.prevLat - prevLat) < 1e-6 &&
      Math.abs(cp.prevLng - prevLng) < 1e-6 &&
      typeof cp.distanceFromPrevMeters === "number" &&
      Number.isFinite(cp.distanceFromPrevMeters);

    let segDist = cp.distanceFromPrevMeters ?? 0;
    let segMethod: "road" | "haversine" = cp.distanceMethod ?? "haversine";
    if (!predecessorSame) {
      const seg = await calc(
        { lat: prevLat, lng: prevLng },
        { lat: cp.lat, lng: cp.lng },
      );
      segDist = seg.distanceMeters;
      segMethod = seg.method;
    }

    cumulativeDistance += segDist;
    const updatedCp: CheckpointLogRecord = {
      ...cp,
      sequence: nextSeq,
      prevLat,
      prevLng,
      prevLabel,
      distanceFromPrevMeters: segDist,
      cumulativeDistanceMeters: cumulativeDistance,
      distanceMethod: segMethod,
    };
    rebuiltCheckpoints.push(updatedCp);

    if (
      cp.sequence !== nextSeq ||
      !predecessorSame ||
      cp.prevLabel !== prevLabel ||
      cp.cumulativeDistanceMeters !== cumulativeDistance
    ) {
      changedCheckpoints.push(updatedCp);
    }

    prevLat = cp.lat;
    prevLng = cp.lng;
    prevLabel = cp.locationLabel;
  }

  const nextLegs: RouteLegSummary[] = [
    buildClockInOriginLeg(shift),
    ...rebuiltCheckpoints.map((cp, idx) => checkpointToRouteLeg(cp, idx + 1)),
  ];

  const lastRemaining =
    rebuiltCheckpoints[rebuiltCheckpoints.length - 1] ?? null;
  let returnLegDistanceMeters = 0;
  let returnLegMethod: "road" | "haversine" | null = null;
  let totalDistanceMeters = cumulativeDistance;

  if (
    shift.clockOutAt &&
    shift.clockOutLat != null &&
    shift.clockOutLng != null
  ) {
    if (
      lastRemaining &&
      lastRemaining.id === originalLastCpId &&
      typeof shift.returnLegDistanceMeters === "number" &&
      shift.returnLegMethod
    ) {
      returnLegDistanceMeters = shift.returnLegDistanceMeters;
      returnLegMethod = shift.returnLegMethod;
    } else {
      const returnSeg = await calc(
        { lat: prevLat, lng: prevLng },
        { lat: shift.clockOutLat, lng: shift.clockOutLng },
      );
      returnLegDistanceMeters = returnSeg.distanceMeters;
      returnLegMethod = returnSeg.method;
    }
    totalDistanceMeters = cumulativeDistance + returnLegDistanceMeters;
    nextLegs.push({
      type: "clock_out",
      sequence: rebuiltCheckpoints.length + 1,
      checkpointLogId: null,
      label: shift.clockOutAddress || "Titik Clock-Out",
      time: shift.clockOutAt,
      lat: shift.clockOutLat,
      lng: shift.clockOutLng,
      distanceFromPrevMeters: returnLegDistanceMeters,
      cumulativeDistanceMeters: totalDistanceMeters,
      distanceMethod: returnLegMethod,
    });
  }

  const updatedShift: AttendanceRecord = {
    ...shift,
    checkpointCount: rebuiltCheckpoints.length,
    returnLegDistanceMeters,
    returnLegMethod,
    totalDistanceMeters,
    routeLegs: nextLegs,
  };

  return {
    updatedShift,
    changedCheckpoints,
    rebuiltCheckpoints,
    lastRemaining,
  };
}
