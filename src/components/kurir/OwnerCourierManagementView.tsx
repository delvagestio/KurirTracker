"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flag,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  UserX,
} from "lucide-react";
import {
  CheckpointAreaProfilesTab,
  type CheckpointAreaFormPayload,
} from "@/components/kurir/CheckpointAreaProfilesTab";
import {
  CourierSettingsDrawer,
  type EditCourierAccountValues,
} from "@/components/kurir/CourierSettingsDrawer";
import { MobileBottomSheet } from "@/components/kurir/MobileBottomSheet";
import {
  OwnerCreateCourierModal,
  type CreateCourierFormValues,
} from "@/components/kurir/OwnerCreateCourierModal";
import { WorkLocationMapPicker } from "@/components/kurir/WorkLocationMapPicker";
import {
  WorkLocationProfilesTab,
  type WorkLocationProfileFormPayload,
} from "@/components/kurir/WorkLocationProfilesTab";
import { isShiftOnWibDate } from "@/lib/geo-distance";
import {
  formatTimeWib,
  getTodayYmdClient,
  kurirApi,
} from "@/lib/kurir-client-api";
import { WORK_DAY_OPTIONS } from "@/lib/schedule-helpers";
import {
  DEFAULT_ALL_AREA_CHECKPOINT_PROFILE,
  DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE,
  type CheckpointAreaProfileRecord,
  type CheckpointPurpose,
  type CourierWorkSettings,
  type ManagedCourierAccount,
  type ShiftLocationRule,
  type WorkLocationProfileRecord,
} from "@/types/courier-settings";
import type { ShiftProfileRecord } from "@/types/schedule";

interface ShiftLocationDraft {
  id: string;
  name: string;
  lat: string;
  lng: string;
  radiusMeters: string;
  purpose: CheckpointPurpose;
  workLocationProfileId?: string | null;
  showMap?: boolean;
}

function formatWorkDaysShort(days: number[]): string {
  if (days.length === 0) return "Belum diatur";
  return WORK_DAY_OPTIONS.filter((opt) => days.includes(opt.value))
    .map((opt) => opt.short)
    .join(", ");
}

interface OwnerCourierManagementViewProps {
  onBack?: () => void;
}

export function OwnerCourierManagementView({
  onBack,
}: OwnerCourierManagementViewProps) {
  const [sectionTab, setSectionTab] = useState<
    "couriers" | "shift-profiles" | "work-locations" | "checkpoint-areas"
  >("couriers");
  const [couriers, setCouriers] = useState<ManagedCourierAccount[]>([]);
  const [shiftProfiles, setShiftProfiles] = useState<ShiftProfileRecord[]>([]);
  const [workLocationProfiles, setWorkLocationProfiles] = useState<
    WorkLocationProfileRecord[]
  >([DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE]);
  const [checkpointAreaProfiles, setCheckpointAreaProfiles] = useState<
    CheckpointAreaProfileRecord[]
  >([DEFAULT_ALL_AREA_CHECKPOINT_PROFILE]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [toggleTarget, setToggleTarget] =
    useState<ManagedCourierAccount | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<ManagedCourierAccount | null>(null);
  const [editingCourierId, setEditingCourierId] = useState<string | null>(null);

  // Shift Profile form state
  const [showShiftForm, setShowShiftForm] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [spName, setSpName] = useState("");
  const [spStart, setSpStart] = useState("08:00");
  const [spEnd, setSpEnd] = useState("17:00");
  const [spTolerance, setSpTolerance] = useState("15");
  const [spWorkDays, setSpWorkDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [spDesc, setSpDesc] = useState("");
  const [spLocations, setSpLocations] = useState<ShiftLocationDraft[]>([]);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg(null);
    }
    try {
      const [courierRes, profileRes, workLocRes, cpAreaRes] = await Promise.all(
        [
          kurirApi.managedCouriers(true),
          kurirApi.shiftProfiles(),
          kurirApi.workLocationProfiles(),
          kurirApi.checkpointAreaProfiles(),
        ],
      );
      setCouriers(courierRes.couriers);
      setShiftProfiles(profileRes.profiles);
      setWorkLocationProfiles(
        workLocRes.profiles.length > 0
          ? workLocRes.profiles
          : [DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE],
      );
      setCheckpointAreaProfiles(
        cpAreaRes.profiles && cpAreaRes.profiles.length > 0
          ? cpAreaRes.profiles
          : [DEFAULT_ALL_AREA_CHECKPOINT_PROFILE],
      );
    } catch (err) {
      if (!silent) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Gagal memuat data manajemen kurir.",
        );
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [courierRes, profileRes, workLocRes, cpAreaRes] =
          await Promise.all([
            kurirApi.managedCouriers(true),
            kurirApi.shiftProfiles(),
            kurirApi.workLocationProfiles(),
            kurirApi.checkpointAreaProfiles(),
          ]);
        if (!active) return;
        setCouriers(courierRes.couriers);
        setShiftProfiles(profileRes.profiles);
        setWorkLocationProfiles(
          workLocRes.profiles.length > 0
            ? workLocRes.profiles
            : [DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE],
        );
        setCheckpointAreaProfiles(
          cpAreaRes.profiles && cpAreaRes.profiles.length > 0
            ? cpAreaRes.profiles
            : [DEFAULT_ALL_AREA_CHECKPOINT_PROFILE],
        );
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Gagal memuat data manajemen kurir.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();

    // Auto-refresh aktivitas real-time kurir setiap 15 detik saat halaman aktif
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadAll(true);
      }
    }, 15_000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [loadAll]);

  const editingCourier = useMemo(
    () => couriers.find((c) => c.id === editingCourierId) ?? null,
    [couriers, editingCourierId],
  );

  async function handleCreateCourier(values: CreateCourierFormValues) {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await kurirApi.createCourier({
        name: values.name,
        username: values.username,
        email: values.email,
        phone: values.phone,
        area: values.area,
        workLocationProfileId: values.workLocationProfileId ?? null,
        workLocationProfileName: values.workLocationProfileName ?? null,
        workLocation: values.workLocation ?? null,
        vehicle: values.vehicle,
        dailyRate: values.dailyRate,
        invoicingRate: values.invoicingRate ?? null,
        temporaryPassword: values.temporaryPassword,
      });
      setShowCreateModal(false);
      setFeedback(
        `Akun kurir ${res.courier.name} (${res.courier.employeeId}) berhasil dibuat dan disimpan ke RTDB.`,
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal membuat akun kurir.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProfile(
    courierId: string,
    values: EditCourierAccountValues,
  ) {
    setSaving(true);
    setErrorMsg(null);
    try {
      const { workLocationProfileId, ...profilePayload } = values;
      let updatedCourier = (
        await kurirApi.updateCourierProfile(courierId, profilePayload)
      ).courier;

      const selectedWorkProfile = workLocationProfileId
        ? workLocationProfiles.find((wp) => wp.id === workLocationProfileId)
        : undefined;
      if (
        selectedWorkProfile &&
        updatedCourier.settings.workLocationProfileId !== selectedWorkProfile.id
      ) {
        const syncedLocation =
          !selectedWorkProfile.isAllArea &&
          typeof selectedWorkProfile.lat === "number" &&
          typeof selectedWorkProfile.lng === "number" &&
          typeof selectedWorkProfile.radiusMeters === "number"
            ? {
                name: selectedWorkProfile.name,
                lat: selectedWorkProfile.lat,
                lng: selectedWorkProfile.lng,
                radiusMeters: selectedWorkProfile.radiusMeters,
              }
            : null;
        updatedCourier = (
          await kurirApi.updateCourierSettings(courierId, {
            workLocationProfileId: selectedWorkProfile.id,
            workLocationProfileName: selectedWorkProfile.name,
            workLocation: syncedLocation,
          })
        ).courier;
      }

      setCouriers((prev) =>
        prev.map((c) =>
          c.id === courierId
            ? {
                ...updatedCourier,
                activeShift: updatedCourier.activeShift ?? c.activeShift,
              }
            : c,
        ),
      );
      setFeedback(`Data akun ${updatedCourier.name} berhasil diperbarui.`);
      setEditingCourierId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal memperbarui data akun kurir.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSettings(
    courierId: string,
    nextSettings: CourierWorkSettings,
  ) {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await kurirApi.updateCourierSettings(courierId, {
        shiftProfileId: nextSettings.shiftProfileId ?? null,
        shiftProfileName: nextSettings.shiftProfileName ?? null,
        workLocationProfileId: nextSettings.workLocationProfileId ?? null,
        workLocationProfileName: nextSettings.workLocationProfileName ?? null,
        workDays: nextSettings.workDays,
        defaultStartTime: nextSettings.defaultStartTime,
        defaultEndTime: nextSettings.defaultEndTime,
        lateToleranceMinutes: nextSettings.lateToleranceMinutes,
        workLocation: nextSettings.workLocation,
        checkpoints: nextSettings.checkpoints,
        checkpointAreaProfileIds: nextSettings.checkpointAreaProfileIds ?? [],
      });
      setCouriers((prev) =>
        prev.map((c) =>
          c.id === courierId
            ? {
                ...res.courier,
                activeShift: res.courier.activeShift ?? c.activeShift,
              }
            : c,
        ),
      );
      setEditingCourierId(null);
      setFeedback(
        `Pengaturan kerja & geo-tagging ${res.courier.name} berhasil disimpan ke RTDB.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan pengaturan kerja kurir.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPassword(courierId: string, tempPassword: string) {
    setSaving(true);
    setErrorMsg(null);
    try {
      await kurirApi.resetCourierPassword(courierId, tempPassword, true);
      const target = couriers.find((c) => c.id === courierId);
      setEditingCourierId(null);
      setFeedback(
        `Kata sandi sementara untuk ${target?.name ?? "kurir"} ditetapkan. Kurir akan diminta menggantinya saat masuk.`,
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal mereset kata sandi kurir.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmToggleActive() {
    if (!toggleTarget) return;
    setSaving(true);
    setErrorMsg(null);
    const nextActive = !toggleTarget.active;
    try {
      const res = await kurirApi.updateCourierStatus(
        toggleTarget.id,
        nextActive,
        nextActive
          ? "Diaktifkan kembali oleh Owner"
          : "Dinonaktifkan oleh Owner",
      );
      setCouriers((prev) =>
        prev.map((c) =>
          c.id === toggleTarget.id
            ? {
                ...res.courier,
                activeShift: res.courier.activeShift ?? c.activeShift,
              }
            : c,
        ),
      );
      setFeedback(
        nextActive
          ? `Akun ${toggleTarget.name} berhasil diaktifkan kembali.`
          : `Akun ${toggleTarget.name} dinonaktifkan. Seluruh riwayat absensi tetap tersimpan.`,
      );
      setToggleTarget(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal mengubah status kurir.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDeleteCourier() {
    if (!deleteTarget) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await kurirApi.deleteCourier(deleteTarget.id, true);
      setCouriers((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      setFeedback(
        `Akun ${deleteTarget.name} (${deleteTarget.employeeId}) telah dihapus permanen.`,
      );
      setDeleteTarget(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menghapus akun kurir.",
      );
    } finally {
      setSaving(false);
    }
  }

  function resetShiftProfileForm() {
    setEditingProfileId(null);
    setSpName("");
    setSpStart("08:00");
    setSpEnd("17:00");
    setSpTolerance("15");
    setSpWorkDays([1, 2, 3, 4, 5, 6]);
    setSpDesc("");
    setSpLocations([]);
  }

  function openCreateShiftProfile() {
    resetShiftProfileForm();
    setShowShiftForm(true);
  }

  function openEditShiftProfile(sp: ShiftProfileRecord) {
    setEditingProfileId(sp.id);
    setSpName(sp.name);
    setSpStart(sp.startTime);
    setSpEnd(sp.endTime);
    setSpTolerance(String(sp.toleranceMinutes));
    setSpWorkDays(sp.workDays);
    setSpDesc(sp.description || "");
    if (sp.locations && sp.locations.length > 0) {
      setSpLocations(
        sp.locations.map((loc) => ({
          id: loc.id,
          name: loc.name,
          lat: String(loc.lat),
          lng: String(loc.lng),
          radiusMeters: String(loc.radiusMeters),
          purpose: loc.purpose,
          workLocationProfileId: loc.workLocationProfileId ?? null,
          showMap: false,
        })),
      );
    } else if (sp.workLocation) {
      setSpLocations([
        {
          id: `loc-${sp.id}-default`,
          name: sp.workLocation.name,
          lat: String(sp.workLocation.lat),
          lng: String(sp.workLocation.lng),
          radiusMeters: String(sp.workLocation.radiusMeters),
          purpose: "both",
          workLocationProfileId: null,
          showMap: false,
        },
      ]);
    } else {
      setSpLocations([]);
    }
    setShowShiftForm(true);
  }

  function handleAddShiftLocation() {
    setSpLocations((prev) => [
      ...prev,
      {
        id: `shloc-${Date.now()}-${prev.length + 1}`,
        name: "",
        lat: "-6.2088",
        lng: "106.8456",
        radiusMeters: "200",
        purpose: "both",
        workLocationProfileId: null,
        showMap: false,
      },
    ]);
  }

  async function handleSaveShiftProfile(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (spName.trim().length < 2) {
      setErrorMsg("Nama profil shift minimal 2 karakter.");
      return;
    }
    if (spStart >= spEnd) {
      setErrorMsg("Jam selesai shift harus lebih besar dari jam mulai.");
      return;
    }
    if (spWorkDays.length === 0) {
      setErrorMsg("Pilih minimal 1 hari kerja.");
      return;
    }

    const tol = Number.parseInt(spTolerance, 10);
    if (!Number.isFinite(tol) || tol < 0 || tol > 180) {
      setErrorMsg("Toleransi harus antara 0 hingga 180 menit.");
      return;
    }

    const validatedLocations: ShiftLocationRule[] = [];
    for (let idx = 0; idx < spLocations.length; idx += 1) {
      const item = spLocations[idx];
      const trimmedName = item.name.trim();
      if (trimmedName.length < 2) {
        setErrorMsg(
          `Nama lokasi ke-${idx + 1} pada Profil Shift minimal 2 karakter.`,
        );
        return;
      }
      const lat = Number.parseFloat(item.lat);
      const lng = Number.parseFloat(item.lng);
      const radiusMeters = Number.parseInt(item.radiusMeters, 10);
      if (
        !Number.isFinite(lat) ||
        lat < -90 ||
        lat > 90 ||
        !Number.isFinite(lng) ||
        lng < -180 ||
        lng > 180 ||
        !Number.isFinite(radiusMeters) ||
        radiusMeters < 20 ||
        radiusMeters > 5000
      ) {
        setErrorMsg(
          `Koordinat atau radius lokasi "${trimmedName}" tidak valid (radius 20-5000m).`,
        );
        return;
      }
      validatedLocations.push({
        id: item.id,
        name: trimmedName,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        radiusMeters,
        purpose: item.purpose,
        workLocationProfileId: item.workLocationProfileId ?? null,
      });
    }

    const payload = {
      name: spName.trim(),
      startTime: spStart,
      endTime: spEnd,
      toleranceMinutes: tol,
      workDays: spWorkDays,
      description: spDesc.trim() || null,
      workLocation: null,
      locations: validatedLocations,
    };

    setSaving(true);
    try {
      if (editingProfileId) {
        const res = await kurirApi.updateShiftProfile(
          editingProfileId,
          payload,
        );
        setShiftProfiles((prev) =>
          prev.map((item) =>
            item.id === editingProfileId ? res.profile : item,
          ),
        );
        setFeedback(`Profil shift "${res.profile.name}" berhasil diperbarui.`);
      } else {
        const res = await kurirApi.createShiftProfile(payload);
        setShiftProfiles((prev) => [...prev, res.profile]);
        setFeedback(`Profil shift "${res.profile.name}" berhasil dibuat.`);
      }
      setShowShiftForm(false);
      resetShiftProfileForm();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan profil shift.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteShiftProfile(sp: ShiftProfileRecord) {
    setSaving(true);
    setErrorMsg(null);
    try {
      await kurirApi.deleteShiftProfile(sp.id);
      setShiftProfiles((prev) => prev.filter((item) => item.id !== sp.id));
      setFeedback(`Profil shift "${sp.name}" berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menghapus profil shift.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateWorkLocationProfile(
    payload: WorkLocationProfileFormPayload,
  ): Promise<boolean> {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await kurirApi.createWorkLocationProfile(payload);
      setWorkLocationProfiles((prev) => [...prev, res.profile]);
      setFeedback(
        `Profil lokasi kerja "${res.profile.name}" berhasil ditambahkan.`,
      );
      return true;
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal menambahkan profil lokasi kerja.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateWorkLocationProfile(
    profileId: string,
    payload: WorkLocationProfileFormPayload,
  ): Promise<boolean> {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await kurirApi.updateWorkLocationProfile(profileId, payload);
      setWorkLocationProfiles((prev) =>
        prev.map((item) => (item.id === profileId ? res.profile : item)),
      );
      setFeedback(
        `Profil lokasi kerja "${res.profile.name}" berhasil diperbarui.`,
      );
      return true;
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal memperbarui profil lokasi kerja.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteWorkLocationProfile(
    profile: WorkLocationProfileRecord,
  ): Promise<void> {
    setSaving(true);
    setErrorMsg(null);
    try {
      await kurirApi.deleteWorkLocationProfile(profile.id);
      setWorkLocationProfiles((prev) =>
        prev.filter((item) => item.id !== profile.id),
      );
      setFeedback(`Profil lokasi kerja "${profile.name}" berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal menghapus profil lokasi kerja.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCheckpointAreaProfile(
    payload: CheckpointAreaFormPayload,
  ): Promise<boolean> {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await kurirApi.createCheckpointAreaProfile(payload);
      setCheckpointAreaProfiles((prev) => [...prev, res.profile]);
      setFeedback(
        `Area Checkpoint "${res.profile.name}" berhasil ditambahkan.`,
      );
      return true;
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal menambahkan area checkpoint.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateCheckpointAreaProfile(
    profileId: string,
    payload: CheckpointAreaFormPayload,
  ): Promise<boolean> {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await kurirApi.updateCheckpointAreaProfile(
        profileId,
        payload,
      );
      setCheckpointAreaProfiles((prev) =>
        prev.map((item) => (item.id === profileId ? res.profile : item)),
      );
      setFeedback(`Area Checkpoint "${res.profile.name}" berhasil diperbarui.`);
      return true;
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal memperbarui area checkpoint.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCheckpointAreaProfile(
    profile: CheckpointAreaProfileRecord,
  ): Promise<void> {
    setSaving(true);
    setErrorMsg(null);
    try {
      await kurirApi.deleteCheckpointAreaProfile(profile.id);
      setCheckpointAreaProfiles((prev) =>
        prev.filter((item) => item.id !== profile.id),
      );
      setCouriers((prev) =>
        prev.map((c) => ({
          ...c,
          settings: {
            ...c.settings,
            checkpointAreaProfileIds: (
              c.settings.checkpointAreaProfileIds ?? []
            ).filter((id) => id !== profile.id),
          },
        })),
      );
      setFeedback(`Area Checkpoint "${profile.name}" berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menghapus area checkpoint.",
      );
    } finally {
      setSaving(false);
    }
  }

  const counts = useMemo(
    () => ({
      all: couriers.length,
      active: couriers.filter((c) => c.active).length,
      inactive: couriers.filter((c) => !c.active).length,
    }),
    [couriers],
  );

  const filteredCouriers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return couriers.filter((c) => {
      if (statusFilter === "active" && !c.active) return false;
      if (statusFilter === "inactive" && c.active) return false;
      if (q) {
        const hay =
          `${c.name} ${c.username} ${c.email} ${c.employeeId} ${c.area}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [couriers, statusFilter, searchQuery]);

  return (
    <div className="flex flex-col w-full pb-8">
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white safe-top pb-10 rounded-b-[28px] shadow-md">
        <div className="relative z-10 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Kembali ke Dashboard"
                data-testid="page-back-btn"
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wide text-teal-100/90">
                Courier Management
              </p>
              <h1 className="font-headline font-bold text-lg text-white truncate">
                Kelola Kurir &amp; Shift
              </h1>
            </div>
          </div>
        </div>
      </section>

      <div className="w-full px-4 -mt-5 relative z-20 space-y-4">
        {/* Section Switcher: 4 Tab Sejajar 1 Baris (Akun Kurir | Profil Shift | Lokasi Kerja | Area Checkpoint) */}
        <div className="grid grid-cols-4 rounded-2xl bg-surface-container-lowest border border-surface-variant/60 p-1 gap-1 shadow-sm">
          <button
            type="button"
            data-testid="owner-tab-couriers"
            onClick={() => setSectionTab("couriers")}
            className={`flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl text-[10px] sm:text-xs font-semibold leading-tight text-center transition-all ${
              sectionTab === "couriers"
                ? "bg-primary-container text-white shadow-xs"
                : "text-secondary hover:text-on-surface"
            }`}
          >
            <UserCog className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">Akun Kurir</span>
          </button>
          <button
            type="button"
            data-testid="owner-tab-shift-profiles"
            onClick={() => setSectionTab("shift-profiles")}
            className={`flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl text-[10px] sm:text-xs font-semibold leading-tight text-center transition-all ${
              sectionTab === "shift-profiles"
                ? "bg-primary-container text-white shadow-xs"
                : "text-secondary hover:text-on-surface"
            }`}
          >
            <CalendarClock className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">Profil Shift</span>
          </button>
          <button
            type="button"
            data-testid="owner-tab-work-locations"
            onClick={() => setSectionTab("work-locations")}
            className={`flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl text-[10px] sm:text-xs font-semibold leading-tight text-center transition-all ${
              sectionTab === "work-locations"
                ? "bg-primary-container text-white shadow-xs"
                : "text-secondary hover:text-on-surface"
            }`}
          >
            <MapPin className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">Lokasi Kerja</span>
          </button>
          <button
            type="button"
            data-testid="owner-tab-checkpoint-areas"
            onClick={() => setSectionTab("checkpoint-areas")}
            className={`flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-xl text-[10px] sm:text-xs font-semibold leading-tight text-center transition-all ${
              sectionTab === "checkpoint-areas"
                ? "bg-primary-container text-white shadow-xs"
                : "text-secondary hover:text-on-surface"
            }`}
          >
            <Flag className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">Checkpoint</span>
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium"
          >
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-emerald-700 font-semibold hover:underline"
            >
              Tutup
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-medium"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              {errorMsg}
            </span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-rose-700 font-semibold hover:underline"
            >
              Tutup
            </button>
          </div>
        )}

        {loading ? (
          <div className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-10 flex items-center justify-center gap-2 text-xs text-secondary">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>Memuat data dari Firebase RTDB...</span>
          </div>
        ) : sectionTab === "couriers" ? (
          <>
            {/* Filter Dropdown + Tambah Kurir & Search Toolbar */}
            <section className="flex flex-col gap-3 bg-surface-container-lowest p-3.5 rounded-2xl border border-surface-variant/60">
              <div className="flex items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(
                      e.target.value as "all" | "active" | "inactive",
                    )
                  }
                  aria-label="Filter status kurir"
                  data-testid="courier-status-filter"
                  className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                >
                  <option value="all">Semua ({counts.all})</option>
                  <option value="active">Aktif ({counts.active})</option>
                  <option value="inactive">Nonaktif ({counts.inactive})</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  data-testid="create-courier-btn"
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95 transition-opacity shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Tambah Kurir</span>
                </button>
              </div>

              <div className="relative flex-1">
                <Search className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, username, atau area..."
                  aria-label="Cari kurir"
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-medium text-on-surface placeholder:text-secondary/70 focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                />
              </div>
            </section>

            {/* Courier List Cards */}
            {filteredCouriers.length === 0 ? (
              <section className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-10 text-center text-xs text-secondary">
                Tidak ada akun kurir yang cocok dengan pencarian.
              </section>
            ) : (
              <section className="grid grid-cols-1 gap-3.5">
                {filteredCouriers.map((courier) => {
                  const assignedCheckpointAreasCount = (
                    courier.settings.checkpointAreaProfileIds ?? []
                  ).length;
                  const todayYmd = getTodayYmdClient();
                  const shift = courier.activeShift ?? null;
                  const isWorkingNow = Boolean(
                    shift &&
                    shift.status === "working" &&
                    shift.clockInAt &&
                    shift.date === todayYmd,
                  );
                  const isCompletedToday = Boolean(
                    shift &&
                    shift.status === "completed" &&
                    shift.clockInAt &&
                    isShiftOnWibDate(
                      {
                        date: shift.date,
                        clockOutAt: shift.clockOutAt,
                      },
                      todayYmd,
                    ),
                  );
                  return (
                    <article
                      key={courier.id}
                      data-testid={`courier-card-${courier.id}`}
                      className={`bg-surface-container-lowest rounded-2xl border p-4 shadow-xs space-y-3 ${
                        courier.active
                          ? "border-surface-variant/60"
                          : "border-surface-variant/50 opacity-75"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={courier.avatarUrl}
                            alt={courier.name}
                            className="w-10 h-10 rounded-full object-cover border border-surface-variant shrink-0"
                          />
                          <div className="min-w-0">
                            <h3 className="font-semibold text-sm text-on-surface truncate">
                              {courier.name}
                            </h3>
                            <p
                              data-testid={`courier-meta-${courier.id}`}
                              className="text-[11px] text-secondary truncate"
                            >
                              @{courier.username} · {courier.area}
                            </p>
                            <div
                              data-testid={`courier-realtime-activity-${courier.id}`}
                              className="mt-1 flex flex-wrap items-center gap-1.5"
                            >
                              {isWorkingNow && shift?.clockInAt ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10.5px] font-semibold">
                                  <span
                                    aria-hidden="true"
                                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"
                                  />
                                  <span>
                                    Clock-In {formatTimeWib(shift.clockInAt)}
                                  </span>
                                  {shift.slaStatus === "late" && (
                                    <span className="text-amber-700 font-bold">
                                      · Telat
                                    </span>
                                  )}
                                </span>
                              ) : isCompletedToday && shift?.clockInAt ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-[10.5px] font-semibold">
                                  <Activity className="w-3 h-3 text-teal-600 shrink-0" />
                                  <span>
                                    Masuk {formatTimeWib(shift.clockInAt)}
                                    {shift.clockOutAt
                                      ? ` · Pulang ${formatTimeWib(shift.clockOutAt)}`
                                      : ""}
                                  </span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-surface-container-low border border-surface-variant/70 text-secondary text-[10.5px] font-medium">
                                  <span
                                    aria-hidden="true"
                                    className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0"
                                  />
                                  <span>Belum Clock-In hari ini</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                            courier.active
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {courier.active ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <UserX className="w-3 h-3" />
                          )}
                          {courier.active ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>

                      {/* Profile completeness bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-secondary">
                            Kelengkapan Profil
                          </span>
                          <span className="font-semibold text-on-surface">
                            {courier.profileCompletenessPct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-surface-container-low overflow-hidden">
                          <div
                            style={{
                              width: `${courier.profileCompletenessPct}%`,
                            }}
                            className={`h-full rounded-full ${
                              courier.profileCompletenessPct >= 80
                                ? "bg-emerald-500"
                                : "bg-amber-500"
                            }`}
                          />
                        </div>
                      </div>

                      {/* Work settings summary */}
                      <div className="grid grid-cols-2 gap-2 text-[11px] bg-surface-container-low/70 rounded-xl p-2.5">
                        <div className="space-y-0.5">
                          <p className="text-secondary flex items-center gap-1">
                            <Clock className="w-3 h-3 text-primary" />
                            {courier.settings.shiftProfileName ||
                              "Jam & Hari Kerja"}
                          </p>
                          <p className="font-semibold text-on-surface">
                            {courier.settings.defaultStartTime} –{" "}
                            {courier.settings.defaultEndTime} WIB
                          </p>
                          <p className="text-[10px] text-secondary truncate">
                            {formatWorkDaysShort(courier.settings.workDays)}
                          </p>
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-secondary flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-primary" />
                            Lokasi &amp; Area Checkpoint
                          </p>
                          <p className="font-semibold text-on-surface truncate">
                            {courier.settings.workLocation?.name ||
                              courier.settings.workLocationProfileName ||
                              courier.area ||
                              "All Area"}
                          </p>
                          <p className="text-[10px] text-secondary">
                            {assignedCheckpointAreasCount > 0
                              ? `${assignedCheckpointAreasCount} area checkpoint`
                              : "Semua area checkpoint"}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setToggleTarget(courier)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                              courier.active
                                ? "bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800"
                                : "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700"
                            }`}
                          >
                            {courier.active ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                Nonaktifkan
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                Aktifkan
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(courier)}
                            aria-label={`Hapus kurir ${courier.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setEditingCourierId(courier.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-primary-container hover:text-white text-primary text-xs font-semibold transition-colors"
                        >
                          <Settings2 className="w-3.5 h-3.5" />
                          Edit &amp; Assign
                        </button>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        ) : sectionTab === "shift-profiles" ? (
          /* Shift Profiles Tab */
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2 bg-surface-container-lowest p-3.5 rounded-2xl border border-surface-variant/60">
              <p className="text-xs font-semibold text-on-surface">
                {shiftProfiles.length} Profil Shift Tersimpan
              </p>
              <button
                type="button"
                onClick={openCreateShiftProfile}
                data-testid="create-shift-profile-btn"
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95 transition-opacity shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Profil Shift</span>
              </button>
            </div>

            {showShiftForm && (
              <form
                onSubmit={handleSaveShiftProfile}
                data-testid="shift-profile-form"
                className="bg-surface-container-lowest rounded-2xl border border-primary/30 p-5 shadow-sm space-y-4 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-headline font-bold text-base text-on-surface">
                    {editingProfileId
                      ? "Ubah Profil Shift"
                      : "Buat Profil Shift Baru"}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setShowShiftForm(false);
                      resetShiftProfileForm();
                    }}
                    className="text-secondary font-semibold hover:underline"
                  >
                    Batal
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1 col-span-2">
                    <label htmlFor="sp-name" className="font-semibold">
                      Nama Profil Shift
                    </label>
                    <input
                      id="sp-name"
                      type="text"
                      required
                      value={spName}
                      onChange={(e) => setSpName(e.target.value)}
                      placeholder="Contoh: Shift Tendean"
                      className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="sp-start" className="font-semibold">
                      Jam Masuk
                    </label>
                    <input
                      id="sp-start"
                      type="time"
                      required
                      value={spStart}
                      onChange={(e) => setSpStart(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-semibold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="sp-end" className="font-semibold">
                      Jam Pulang
                    </label>
                    <input
                      id="sp-end"
                      type="time"
                      required
                      value={spEnd}
                      onChange={(e) => setSpEnd(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="sp-tol" className="font-semibold">
                      Toleransi Terlambat (menit)
                    </label>
                    <input
                      id="sp-tol"
                      type="number"
                      min={0}
                      max={180}
                      value={spTolerance}
                      onChange={(e) => setSpTolerance(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-semibold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="sp-desc" className="font-semibold">
                      Keterangan (opsional)
                    </label>
                    <input
                      id="sp-desc"
                      type="text"
                      value={spDesc}
                      onChange={(e) => setSpDesc(e.target.value)}
                      placeholder="Contoh: Area Jakarta Selatan dan sekitarnya"
                      className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="font-semibold block">Hari Kerja Shift</span>
                  <div className="grid grid-cols-7 gap-1.5 max-w-md">
                    {WORK_DAY_OPTIONS.map((opt) => {
                      const active = spWorkDays.includes(opt.value);
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            setSpWorkDays((prev) =>
                              prev.includes(opt.value)
                                ? prev.filter((d) => d !== opt.value)
                                : [...prev, opt.value].sort((a, b) => a - b),
                            )
                          }
                          className={`h-9 rounded-xl font-semibold border transition-colors ${
                            active
                              ? "bg-primary-container text-white border-primary-container"
                              : "bg-surface-container-low text-secondary border-surface-variant"
                          }`}
                        >
                          {opt.short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-on-surface flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-primary" />
                        Lokasi Clock-In &amp; Clock-Out (Opsional)
                      </p>
                      <p className="text-[11px] text-secondary mt-0.5">
                        Tambahkan titik lokasi berbeda untuk Clock-In dan
                        Clock-Out tanpa batasan jumlah.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddShiftLocation}
                      data-testid="add-shift-location-btn"
                      className="h-9 px-3 rounded-xl bg-primary-container text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambahkan Lokasi</span>
                    </button>
                  </div>

                  {spLocations.length === 0 ? (
                    <p className="text-[11px] text-secondary bg-surface-container-lowest rounded-xl px-3 py-2.5 border border-dashed border-surface-variant">
                      Belum ada lokasi khusus di shift ini. Kurir akan mengikuti
                      Lokasi Kerja / Area Operasional masing-masing.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {spLocations.map((loc, idx) => (
                        <div
                          key={loc.id}
                          className="rounded-xl bg-surface-container-lowest border border-surface-variant/70 p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-primary">
                              Lokasi #{idx + 1}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setSpLocations((prev) =>
                                    prev.map((row) =>
                                      row.id === loc.id
                                        ? { ...row, showMap: !row.showMap }
                                        : row,
                                    ),
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-surface-container-low text-[10px] font-semibold text-primary border border-surface-variant"
                              >
                                {loc.showMap ? "Tutup Peta" : "Pilih di Peta"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSpLocations((prev) =>
                                    prev.filter((row) => row.id !== loc.id),
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[10px] font-semibold border border-rose-200"
                              >
                                Hapus
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <select
                              aria-label={`Ambil dari Lokasi Kerja untuk lokasi #${idx + 1}`}
                              value={loc.workLocationProfileId || ""}
                              onChange={(e) => {
                                const pickedId = e.target.value;
                                if (!pickedId) {
                                  setSpLocations((prev) =>
                                    prev.map((row) =>
                                      row.id === loc.id
                                        ? {
                                            ...row,
                                            workLocationProfileId: null,
                                          }
                                        : row,
                                    ),
                                  );
                                  return;
                                }
                                const profile = workLocationProfiles.find(
                                  (wp) => wp.id === pickedId,
                                );
                                if (!profile) return;
                                setSpLocations((prev) =>
                                  prev.map((row) =>
                                    row.id === loc.id
                                      ? {
                                          ...row,
                                          workLocationProfileId: profile.id,
                                          name: profile.name,
                                          lat:
                                            typeof profile.lat === "number"
                                              ? String(profile.lat)
                                              : row.lat,
                                          lng:
                                            typeof profile.lng === "number"
                                              ? String(profile.lng)
                                              : row.lng,
                                          radiusMeters:
                                            typeof profile.radiusMeters ===
                                            "number"
                                              ? String(profile.radiusMeters)
                                              : row.radiusMeters,
                                        }
                                      : row,
                                  ),
                                );
                              }}
                              className="h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-medium"
                            >
                              <option value="">
                                -- Isi Manual / Pilih Profil Lokasi --
                              </option>
                              {workLocationProfiles
                                .filter(
                                  (wp) =>
                                    !wp.isAllArea &&
                                    typeof wp.lat === "number" &&
                                    typeof wp.lng === "number",
                                )
                                .map((wp) => (
                                  <option key={wp.id} value={wp.id}>
                                    {wp.name} ({wp.radiusMeters ?? 150}m)
                                  </option>
                                ))}
                            </select>

                            <select
                              aria-label={`Keperluan lokasi #${idx + 1}`}
                              value={loc.purpose}
                              onChange={(e) =>
                                setSpLocations((prev) =>
                                  prev.map((row) =>
                                    row.id === loc.id
                                      ? {
                                          ...row,
                                          purpose: e.target
                                            .value as CheckpointPurpose,
                                        }
                                      : row,
                                  ),
                                )
                              }
                              className="h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold"
                            >
                              <option value="both">
                                Clock-In &amp; Clock-Out
                              </option>
                              <option value="clock-in">Khusus Clock-In</option>
                              <option value="clock-out">
                                Khusus Clock-Out
                              </option>
                            </select>
                          </div>

                          <input
                            type="text"
                            value={loc.name}
                            onChange={(e) =>
                              setSpLocations((prev) =>
                                prev.map((row) =>
                                  row.id === loc.id
                                    ? { ...row, name: e.target.value }
                                    : row,
                                ),
                              )
                            }
                            placeholder="Nama Hub / Titik (mis. Hub Tendean)"
                            className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                          />

                          <div className="grid grid-cols-3 gap-2">
                            <input
                              type="text"
                              aria-label={`Latitude lokasi #${idx + 1}`}
                              value={loc.lat}
                              onChange={(e) =>
                                setSpLocations((prev) =>
                                  prev.map((row) =>
                                    row.id === loc.id
                                      ? { ...row, lat: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                              placeholder="Latitude"
                              className="h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant font-mono"
                            />
                            <input
                              type="text"
                              aria-label={`Longitude lokasi #${idx + 1}`}
                              value={loc.lng}
                              onChange={(e) =>
                                setSpLocations((prev) =>
                                  prev.map((row) =>
                                    row.id === loc.id
                                      ? { ...row, lng: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                              placeholder="Longitude"
                              className="h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant font-mono"
                            />
                            <input
                              type="number"
                              aria-label={`Radius lokasi #${idx + 1}`}
                              min={20}
                              max={5000}
                              value={loc.radiusMeters}
                              onChange={(e) =>
                                setSpLocations((prev) =>
                                  prev.map((row) =>
                                    row.id === loc.id
                                      ? { ...row, radiusMeters: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                              placeholder="Radius (m)"
                              className="h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant font-semibold"
                            />
                          </div>

                          {loc.showMap && (
                            <WorkLocationMapPicker
                              name={
                                loc.name.trim() || `Lokasi Shift #${idx + 1}`
                              }
                              lat={Number.parseFloat(loc.lat)}
                              lng={Number.parseFloat(loc.lng)}
                              radiusMeters={
                                Number.parseInt(loc.radiusMeters, 10) || 200
                              }
                              onChange={(next) =>
                                setSpLocations((prev) =>
                                  prev.map((row) =>
                                    row.id === loc.id
                                      ? {
                                          ...row,
                                          lat: next.lat.toFixed(6),
                                          lng: next.lng.toFixed(6),
                                          radiusMeters: String(
                                            next.radiusMeters,
                                          ),
                                        }
                                      : row,
                                  ),
                                )
                              }
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowShiftForm(false);
                      resetShiftProfileForm();
                    }}
                    className="h-10 px-4 rounded-xl bg-surface-container-low text-secondary font-semibold"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    data-testid="save-shift-profile-btn"
                    className="h-10 px-5 rounded-xl bg-primary-container text-white font-semibold hover:opacity-95 disabled:opacity-60"
                  >
                    {saving ? "Menyimpan..." : "Simpan Profil Shift"}
                  </button>
                </div>
              </form>
            )}

            {shiftProfiles.length === 0 ? (
              <div className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-10 text-center text-xs text-secondary">
                Belum ada profil shift. Tekan &ldquo;Buat Profil Shift&rdquo;
                untuk menambahkan template jadwal kerja.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5">
                {shiftProfiles.map((sp) => (
                  <article
                    key={sp.id}
                    data-testid={`shift-profile-card-${sp.id}`}
                    className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-4 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-headline font-bold text-sm text-on-surface truncate">
                          {sp.name}
                        </h3>
                        <p className="text-xs font-mono font-semibold text-primary mt-0.5">
                          {sp.startTime} – {sp.endTime} WIB
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-[10px] font-bold shrink-0">
                        Toleransi {sp.toleranceMinutes}m
                      </span>
                    </div>

                    {sp.description && (
                      <p className="text-xs text-secondary">{sp.description}</p>
                    )}

                    <div className="text-[11px] bg-surface-container-low/70 rounded-xl p-2.5 space-y-1">
                      <p className="text-secondary">
                        Hari Kerja:{" "}
                        <span className="font-semibold text-on-surface">
                          {formatWorkDaysShort(sp.workDays)}
                        </span>
                      </p>
                      <p className="text-secondary">
                        Lokasi Absensi:{" "}
                        <span className="font-semibold text-on-surface">
                          {sp.locations && sp.locations.length > 0
                            ? sp.locations
                                .map(
                                  (loc) =>
                                    `${loc.name} (${loc.purpose === "both" ? "In/Out" : loc.purpose === "clock-in" ? "Clock-In" : "Clock-Out"}, ${loc.radiusMeters}m)`,
                                )
                                .join(" · ")
                            : sp.workLocation
                              ? `${sp.workLocation.name} (${sp.workLocation.radiusMeters}m)`
                              : "Mengikuti lokasi kerja masing-masing kurir"}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditShiftProfile(sp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold border border-surface-variant"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteShiftProfile(sp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold border border-rose-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Hapus
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : sectionTab === "work-locations" ? (
          <WorkLocationProfilesTab
            profiles={workLocationProfiles}
            saving={saving}
            onError={setErrorMsg}
            onCreate={handleCreateWorkLocationProfile}
            onUpdate={handleUpdateWorkLocationProfile}
            onDelete={handleDeleteWorkLocationProfile}
          />
        ) : (
          <CheckpointAreaProfilesTab
            profiles={checkpointAreaProfiles}
            saving={saving}
            onError={setErrorMsg}
            onCreate={handleCreateCheckpointAreaProfile}
            onUpdate={handleUpdateCheckpointAreaProfile}
            onDelete={handleDeleteCheckpointAreaProfile}
          />
        )}

        {showCreateModal && (
          <OwnerCreateCourierModal
            existingCouriers={couriers}
            workLocationProfiles={workLocationProfiles}
            onCreate={(values) => void handleCreateCourier(values)}
            onClose={() => setShowCreateModal(false)}
          />
        )}

        {editingCourier && (
          <CourierSettingsDrawer
            key={editingCourier.id}
            courier={editingCourier}
            shiftProfiles={shiftProfiles}
            workLocationProfiles={workLocationProfiles}
            checkpointAreaProfiles={checkpointAreaProfiles}
            saving={saving}
            onSaveProfile={handleSaveProfile}
            onSaveSettings={handleSaveSettings}
            onResetPassword={handleResetPassword}
            onClose={() => setEditingCourierId(null)}
          />
        )}

        {toggleTarget && (
          <MobileBottomSheet
            title={
              toggleTarget.active
                ? `Nonaktifkan ${toggleTarget.name}?`
                : `Aktifkan Kembali ${toggleTarget.name}?`
            }
            eyebrow="Konfirmasi Status Akun"
            onClose={() => setToggleTarget(null)}
            footer={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setToggleTarget(null)}
                  className="flex-1 min-h-11 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleConfirmToggleActive()}
                  className={`flex-1 min-h-11 rounded-xl text-white text-xs font-semibold ${
                    toggleTarget.active
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-primary-container hover:opacity-95"
                  }`}
                >
                  {toggleTarget.active ? "Ya, Nonaktifkan" : "Ya, Aktifkan"}
                </button>
              </div>
            }
          >
            <p className="text-xs text-secondary leading-relaxed">
              {toggleTarget.active
                ? "Kurir tidak akan dapat masuk ke aplikasi dan tidak muncul pada pilihan jadwal baru, namun seluruh riwayat absensi tetap tersimpan dan tampil di laporan."
                : "Kurir akan dapat masuk kembali dan dijadwalkan seperti biasa."}
            </p>
          </MobileBottomSheet>
        )}

        {deleteTarget && (
          <MobileBottomSheet
            title={`Hapus Permanen ${deleteTarget.name}?`}
            eyebrow="Tindakan Permanen"
            onClose={() => setDeleteTarget(null)}
            footer={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="flex-1 min-h-11 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving}
                  data-testid="delete-courier-confirm-btn"
                  onClick={() => void handleConfirmDeleteCourier()}
                  className="flex-1 min-h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                >
                  {saving ? "Menghapus..." : "Ya, Hapus Akun"}
                </button>
              </div>
            }
          >
            <p className="text-xs text-secondary leading-relaxed">
              Akun ({deleteTarget.employeeId}), kredensial login, dan sesi kurir
              akan dihapus permanen dan kurir tidak dapat masuk lagi.
            </p>
          </MobileBottomSheet>
        )}
      </div>
    </div>
  );
}
