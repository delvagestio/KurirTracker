import type { ActiveShiftRecord } from "@/types/kurir";

export type CheckpointPurpose = "clock-in" | "clock-out" | "both";

export interface CourierCheckpoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  purpose: CheckpointPurpose;
  active: boolean;
}

export interface CourierWorkLocation {
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface CheckpointAreaProfileRecord {
  id: string;
  name: string;
  isAllArea: boolean;
  lat: number | null;
  lng: number | null;
  radiusMeters: number | null;
  description?: string | null;
  isDefault?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const ALL_AREA_CHECKPOINT_PROFILE_ID = "all-area-checkpoint";

export const DEFAULT_ALL_AREA_CHECKPOINT_PROFILE: CheckpointAreaProfileRecord =
  {
    id: ALL_AREA_CHECKPOINT_PROFILE_ID,
    name: "All Area",
    isAllArea: true,
    lat: null,
    lng: null,
    radiusMeters: null,
    description:
      "Default — kurir dapat merekam checkpoint di mana saja tanpa batasan radius lokasi.",
    isDefault: true,
    createdBy: "system",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

export interface ShiftLocationRule {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  purpose: CheckpointPurpose;
  workLocationProfileId?: string | null;
}

export const ALL_AREA_WORK_LOCATION_PROFILE_ID = "all-area";

export interface WorkLocationProfileRecord {
  id: string;
  name: string;
  isAllArea: boolean;
  lat: number | null;
  lng: number | null;
  radiusMeters: number | null;
  description?: string | null;
  isDefault?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE: WorkLocationProfileRecord =
  {
    id: ALL_AREA_WORK_LOCATION_PROFILE_ID,
    name: "All Area",
    isAllArea: true,
    lat: null,
    lng: null,
    radiusMeters: null,
    description:
      "Default — kurir dapat absen di mana saja tanpa batasan radius lokasi.",
    isDefault: true,
    createdBy: "system",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

export interface CourierWorkSettings {
  courierId: string;
  shiftProfileId?: string | null;
  shiftProfileName?: string | null;
  workLocationProfileId?: string | null;
  workLocationProfileName?: string | null;
  workDays: number[]; // 0 = Minggu .. 6 = Sabtu
  defaultStartTime: string; // HH:mm
  defaultEndTime: string; // HH:mm
  lateToleranceMinutes: number | null;
  workLocation: CourierWorkLocation | null;
  checkpoints: CourierCheckpoint[];
  checkpointAreaProfileIds?: string[];
  updatedBy: string;
  updatedAt: string;
}

export interface ManagedCourierAccount {
  id: string;
  name: string;
  username: string;
  email: string;
  phone: string;
  employeeId: string;
  role?: "kurir" | "administrator";
  area: string;
  vehicle: string;
  vehiclePlate?: string | null;
  birthDate?: string | null;
  address?: string | null;
  avatarUrl: string;
  active: boolean;
  deactivatedAt: string | null;
  profileCompletenessPct: number;
  dailyRate: number;
  invoicingRate?: number | null;
  mustChangePassword?: boolean;
  settings: CourierWorkSettings;
  activeShift?: ActiveShiftRecord | null;
}
