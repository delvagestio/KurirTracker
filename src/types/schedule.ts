import type {
  CheckpointAreaProfileRecord,
  CourierCheckpoint,
  CourierWorkLocation,
  ShiftLocationRule,
} from "@/types/courier-settings";
import type { LeaveRequestType, ShiftScheduleStatus } from "@/types/kurir";

export interface ScheduleCourierOption {
  id: string;
  name: string;
  employeeId: string;
  area: string;
  avatarUrl: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  lateToleranceMinutes?: number;
}

export interface WeeklyShiftItem {
  shiftId: string;
  courierId: string;
  courierName: string;
  employeeId: string;
  area: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  toleranceMinutes: number;
  status: ShiftScheduleStatus;
  note: string | null;
  updatedAt?: string;
  cancelledAt?: string;
  isModified?: boolean;
}

export interface WeeklyLeaveOverlay {
  id: string;
  courierId: string;
  courierName: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  type: LeaveRequestType;
  status: "approved";
  reason: string;
  reviewNote?: string | null;
}

export interface ShiftFormValues {
  courierId: string;
  date: string;
  startTime: string;
  endTime: string;
  toleranceMinutes: number;
  note: string;
}

export interface MyScheduleDayItem {
  id: string;
  date: string;
  status: "scheduled" | "on_leave" | "off";
  shift: {
    shiftId: string;
    startTime: string;
    endTime: string;
    toleranceMinutes: number;
    note: string | null;
    area: string;
  } | null;
  leave: {
    id: string;
    type: LeaveRequestType;
    startDate: string;
    endDate: string;
    reason: string;
    reviewNote: string | null;
  } | null;
}

export interface CourierDefaultShiftInfo {
  label: string;
  startTime: string;
  endTime: string;
  area: string;
}

export interface MyScheduleOverviewResponse {
  today: MyScheduleDayItem;
  upcoming: MyScheduleDayItem[];
  days?: MyScheduleDayItem[];
  startDate?: string;
  endDate?: string;
  mode?: "week" | "range";
  defaultShift?: CourierDefaultShiftInfo;
  workLocationProfileId?: string | null;
  workLocationProfileName?: string | null;
  workLocationIsAllArea?: boolean;
  workLocation?: CourierWorkLocation | null;
  checkpoints?: CourierCheckpoint[];
  shiftLocations?: ShiftLocationRule[];
  checkpointAreaProfiles?: CheckpointAreaProfileRecord[];
}

export interface ShiftProfileRecord {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  toleranceMinutes: number;
  workDays: number[];
  description?: string | null;
  workLocation?: CourierWorkLocation | null;
  locations?: ShiftLocationRule[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}
