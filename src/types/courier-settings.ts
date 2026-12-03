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

export interface CourierWorkSettings {
  courierId: string;
  shiftProfileId?: string | null;
  shiftProfileName?: string | null;
  workDays: number[]; // 0 = Minggu .. 6 = Sabtu
  defaultStartTime: string; // HH:mm
  defaultEndTime: string; // HH:mm
  lateToleranceMinutes: number | null;
  workLocation: CourierWorkLocation | null;
  checkpoints: CourierCheckpoint[];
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
  mustChangePassword?: boolean;
  settings: CourierWorkSettings;
  activeShift?: ActiveShiftRecord | null;
}
