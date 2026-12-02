import type { UserRole } from "@/types/kurir";

/**
 * Daftar resource dan aksi kontrol akses KurirTracker.
 * Modul ini aman diimpor oleh server maupun klien (bebas secret & bebas server-only).
 */
export const statement = {
  attendance: ["read-own", "read-any", "clock-in", "clock-out"],
  shifts: ["read-own", "read-any"],
  schedules: ["read-own", "read-any", "create", "update", "cancel"],
  leaves: ["read-own", "read-any", "create", "cancel-own", "review"],
  couriers: ["read-any", "manage"],
  slaConfig: ["read", "update"],
  reports: ["read-any", "export-csv"],
  auditLog: ["read-any"],
  profile: ["read-own", "update-own"],
  checkpoints: ["scan", "read-own", "read-any"],
} as const;

export type AppRole = UserRole;
export type Resource = keyof typeof statement;
export type ActionFor<R extends Resource> = (typeof statement)[R][number];

export type Permissions = Partial<{
  [R in Resource]: readonly ActionFor<R>[];
}>;

export const ROLE_PERMISSIONS: Record<
  AppRole,
  { [R in Resource]: readonly ActionFor<R>[] }
> = {
  kurir: {
    attendance: ["read-own", "clock-in", "clock-out"],
    shifts: ["read-own"],
    schedules: ["read-own"],
    leaves: ["read-own", "create", "cancel-own"],
    couriers: [],
    slaConfig: ["read"],
    reports: [],
    auditLog: [],
    profile: ["read-own", "update-own"],
    checkpoints: ["scan", "read-own"],
  },
  administrator: {
    attendance: ["read-own", "read-any", "clock-in", "clock-out"],
    shifts: ["read-own", "read-any"],
    schedules: ["read-own", "read-any", "create", "update", "cancel"],
    leaves: ["read-own", "read-any", "review"],
    couriers: ["read-any", "manage"],
    slaConfig: ["read", "update"],
    reports: ["read-any", "export-csv"],
    auditLog: ["read-any"],
    profile: ["read-own", "update-own"],
    checkpoints: ["read-any"],
  },
} as const;

export const DEFAULT_ROLE: AppRole = "kurir";
export const OWNER_ROLES: readonly AppRole[] = ["administrator"] as const;

export function isValidRole(value: unknown): value is AppRole {
  return value === "kurir" || value === "administrator";
}

export function isOwnerRole(role: string | null | undefined): boolean {
  return role === "administrator" || role === "owner";
}

export function normalizeUserRole(role: string | null | undefined): AppRole {
  return isOwnerRole(role) ? "administrator" : "kurir";
}

/**
 * Mengecek apakah peran memiliki izin untuk satu aksi pada satu resource.
 */
export function hasPermission<R extends Resource>(
  role: AppRole | string | null | undefined,
  resource: R,
  action: ActionFor<R>,
): boolean {
  if (!isValidRole(role)) return false;
  const allowed = ROLE_PERMISSIONS[role][resource] as readonly string[];
  return allowed.includes(action);
}

/**
 * Mengecek apakah peran memenuhi seluruh matriks izin yang disyaratkan.
 */
export function hasPermissions(
  role: AppRole | string | null | undefined,
  required: Permissions,
): boolean {
  if (!isValidRole(role)) return false;
  for (const [resource, actions] of Object.entries(required) as Array<
    [Resource, readonly string[] | undefined]
  >) {
    if (!actions || actions.length === 0) continue;
    const allowed = ROLE_PERMISSIONS[role][resource] as readonly string[];
    for (const action of actions) {
      if (!allowed.includes(action)) {
        return false;
      }
    }
  }
  return true;
}
