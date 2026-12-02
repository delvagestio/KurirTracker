export type ComplianceStatus =
  | "scheduled"
  | "present"
  | "late"
  | "not_clocked_in"
  | "absent"
  | "on_leave"
  | "unscheduled";

export type LocationVerificationStatus =
  | "valid"
  | "outside_radius"
  | "location_unavailable"
  | "unconfigured";

export type LeaveKind = "izin" | "sakit" | "cuti";

export interface ComplianceScheduleInfo {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  toleranceMinutes: number;
  note: string | null;
}

export interface ComplianceAttendanceInfo {
  id: string;
  clockInAt: string; // ISO string
  clockOutAt: string | null;
  clockInAddress: string;
  clockOutAddress: string | null;
  clockInLat: number;
  clockInLng: number;
  clockInAccuracy: number;
  clockInPhoto: string | null;
  lateMinutes: number;
  durationHours: number | null;
  checkpointName: string | null;
  distanceMeters: number | null;
  checkpointRadiusMeters: number | null;
  locationStatus: LocationVerificationStatus;
}

export interface ComplianceLeaveInfo {
  id: string;
  type: LeaveKind;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reason: string;
  status: "approved";
  approvedBy: string;
  approvedAt: string;
  reviewNote: string | null;
}

export interface ComplianceBoardItem {
  id: string;
  courierId: string;
  courierName: string;
  employeeId: string;
  area: string;
  vehicle: string;
  avatarUrl: string;
  phone: string;
  date: string;
  status: ComplianceStatus;
  statusReason: string;
  schedule: ComplianceScheduleInfo | null;
  attendance: ComplianceAttendanceInfo | null;
  leave: ComplianceLeaveInfo | null;
}

export interface ComplianceSummaryCounts {
  total: number;
  scheduled: number;
  present: number;
  late: number;
  not_clocked_in: number;
  absent: number;
  on_leave: number;
  unscheduled: number;
  outsideLocationCount: number;
}

export interface ComplianceBoardResponse {
  date: string;
  updatedAt: string;
  isMock?: boolean;
  summary: ComplianceSummaryCounts;
  items: ComplianceBoardItem[];
}
