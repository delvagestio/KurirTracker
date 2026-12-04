"use client";

import { useState } from "react";
import { Flag, Globe, Pencil, Plus, Trash2 } from "lucide-react";
import { WorkLocationMapPicker } from "@/components/kurir/WorkLocationMapPicker";
import { formatCoordPair } from "@/lib/geo-distance";
import {
  ALL_AREA_CHECKPOINT_PROFILE_ID,
  type CheckpointAreaProfileRecord,
} from "@/types/courier-settings";

export interface CheckpointAreaFormPayload {
  name: string;
  isAllArea: boolean;
  lat: number | null;
  lng: number | null;
  radiusMeters: number | null;
  description: string | null;
}

interface CheckpointAreaProfilesTabProps {
  profiles: CheckpointAreaProfileRecord[];
  saving: boolean;
  onError: (message: string | null) => void;
  onCreate: (payload: CheckpointAreaFormPayload) => Promise<boolean>;
  onUpdate: (
    profileId: string,
    payload: CheckpointAreaFormPayload,
  ) => Promise<boolean>;
  onDelete: (profile: CheckpointAreaProfileRecord) => Promise<void>;
}

export function CheckpointAreaProfilesTab({
  profiles,
  saving,
  onError,
  onCreate,
  onUpdate,
  onDelete,
}: CheckpointAreaProfilesTabProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [isAllArea, setIsAllArea] = useState(false);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [radiusMeters, setRadiusMeters] = useState("300");
  const [description, setDescription] = useState("");

  function resetForm() {
    setEditingId(null);
    setName("");
    setIsAllArea(false);
    setLat("");
    setLng("");
    setRadiusMeters("300");
    setDescription("");
  }

  function openCreate() {
    resetForm();
    onError(null);
    setShowForm(true);
  }

  function openEdit(profile: CheckpointAreaProfileRecord) {
    setEditingId(profile.id);
    setName(profile.name);
    setIsAllArea(Boolean(profile.isAllArea));
    setLat(typeof profile.lat === "number" ? String(profile.lat) : "");
    setLng(typeof profile.lng === "number" ? String(profile.lng) : "");
    setRadiusMeters(
      typeof profile.radiusMeters === "number"
        ? String(profile.radiusMeters)
        : "300",
    );
    setDescription(profile.description || "");
    onError(null);
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onError(null);

    if (name.trim().length < 2) {
      onError("Nama area checkpoint minimal 2 karakter.");
      return;
    }

    let parsedLat: number | null = null;
    let parsedLng: number | null = null;
    let parsedRadius: number | null = null;

    if (!isAllArea) {
      const latNum = Number.parseFloat(lat);
      const lngNum = Number.parseFloat(lng);
      const radNum = Number.parseInt(radiusMeters, 10);
      if (
        !Number.isFinite(latNum) ||
        latNum < -90 ||
        latNum > 90 ||
        !Number.isFinite(lngNum) ||
        lngNum < -180 ||
        lngNum > 180
      ) {
        onError(
          "Pilih titik koordinat area checkpoint di peta atau masukkan Latitude & Longitude yang valid.",
        );
        return;
      }
      if (!Number.isFinite(radNum) || radNum < 20 || radNum > 5000) {
        onError("Radius geofence harus antara 20 hingga 5000 meter.");
        return;
      }
      parsedLat = Number(latNum.toFixed(6));
      parsedLng = Number(lngNum.toFixed(6));
      parsedRadius = radNum;
    }

    const payload: CheckpointAreaFormPayload = {
      name: name.trim(),
      isAllArea,
      lat: parsedLat,
      lng: parsedLng,
      radiusMeters: parsedRadius,
      description: description.trim() || null,
    };

    const ok = editingId
      ? await onUpdate(editingId, payload)
      : await onCreate(payload);
    if (ok) {
      setShowForm(false);
      resetForm();
    }
  }

  return (
    <section className="space-y-4" data-testid="checkpoint-areas-tab-panel">
      <div className="flex items-center justify-between gap-2 bg-surface-container-lowest p-3.5 rounded-2xl border border-surface-variant/60">
        <p className="text-xs font-semibold text-on-surface">
          {profiles.length} Profil Area Checkpoint
        </p>
        <button
          type="button"
          onClick={openCreate}
          data-testid="create-checkpoint-area-btn"
          className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95 transition-opacity shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Area</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          data-testid="checkpoint-area-profile-form"
          className="bg-surface-container-lowest rounded-2xl border border-primary/30 p-4 sm:p-5 shadow-sm space-y-4 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-headline font-bold text-base text-on-surface">
              {editingId
                ? "Ubah Area Checkpoint"
                : "Tambah Area Checkpoint"}
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="text-secondary font-semibold hover:underline"
            >
              Batal
            </button>
          </div>

          <div className="space-y-1">
            <label htmlFor="checkpoint-area-name" className="font-semibold">
              Nama Area Checkpoint
            </label>
            <input
              id="checkpoint-area-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Zona Gudang Timur"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
            />
          </div>

          <div className="space-y-1.5">
            <span className="font-semibold block">Mode Area Checkpoint</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsAllArea(false)}
                className={`h-10 px-3 rounded-xl font-semibold border flex items-center justify-center gap-1.5 transition-colors ${
                  !isAllArea
                    ? "bg-primary-container text-white border-primary-container"
                    : "bg-surface-container-low text-secondary border-surface-variant"
                }`}
              >
                <Flag className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Titik Geofence</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAllArea(true)}
                className={`h-10 px-3 rounded-xl font-semibold border flex items-center justify-center gap-1.5 transition-colors ${
                  isAllArea
                    ? "bg-primary-container text-white border-primary-container"
                    : "bg-surface-container-low text-secondary border-surface-variant"
                }`}
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">All Area</span>
              </button>
            </div>
          </div>

          {isAllArea ? (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2">
              <Globe className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <p className="text-[11px] leading-relaxed">
                Mode <strong>All Area</strong> mengizinkan kurir merekam
                checkpoint dari lokasi mana saja tanpa batasan radius geofence.
              </p>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label htmlFor="cp-area-lat" className="text-secondary">
                    Latitude
                  </label>
                  <input
                    id="cp-area-lat"
                    type="text"
                    required={!isAllArea}
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    placeholder="-6.2088"
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cp-area-lng" className="text-secondary">
                    Longitude
                  </label>
                  <input
                    id="cp-area-lng"
                    type="text"
                    required={!isAllArea}
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    placeholder="106.8456"
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cp-area-radius" className="text-secondary">
                    Radius (m)
                  </label>
                  <input
                    id="cp-area-radius"
                    type="number"
                    required={!isAllArea}
                    min={20}
                    max={5000}
                    value={radiusMeters}
                    onChange={(e) => setRadiusMeters(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant font-semibold"
                  />
                </div>
              </div>

              <WorkLocationMapPicker
                name={name}
                lat={Number.parseFloat(lat)}
                lng={Number.parseFloat(lng)}
                radiusMeters={Number.parseInt(radiusMeters, 10) || 300}
                onChange={(next) => {
                  if (next.name && !name.trim()) setName(next.name);
                  setLat(String(next.lat));
                  setLng(String(next.lng));
                  setRadiusMeters(String(next.radiusMeters));
                }}
              />
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="checkpoint-area-desc" className="font-semibold">
              Keterangan (opsional)
            </label>
            <input
              id="checkpoint-area-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Drop point & gerai rekanan area timur"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="h-10 px-4 rounded-xl bg-surface-container-low text-secondary font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="save-checkpoint-area-profile-btn"
              className="h-10 px-5 rounded-xl bg-primary-container text-white font-semibold hover:opacity-95 disabled:opacity-60"
            >
              {saving ? "Menyimpan..." : "Simpan Area Checkpoint"}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-3.5">
        {profiles.map((profile) => {
          const isBuiltInDefault =
            profile.id === ALL_AREA_CHECKPOINT_PROFILE_ID ||
            Boolean(profile.isDefault);
          return (
            <article
              key={profile.id}
              data-testid={`checkpoint-area-card-${profile.id}`}
              className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-4 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-primary-fixed/80 text-primary flex items-center justify-center shrink-0">
                    {profile.isAllArea ? (
                      <Globe className="w-4 h-4" />
                    ) : (
                      <Flag className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-headline font-bold text-sm text-on-surface truncate">
                      {profile.name}
                    </h3>
                    <p className="text-[11px] text-secondary mt-0.5">
                      {profile.isAllArea
                        ? "Bisa checkpoint di mana saja"
                        : typeof profile.lat === "number" &&
                            typeof profile.lng === "number"
                          ? formatCoordPair(profile.lat, profile.lng)
                          : "Koordinat belum diatur"}
                    </p>
                  </div>
                </div>

                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    isBuiltInDefault
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : profile.isAllArea
                        ? "bg-teal-50 text-teal-700 border border-teal-200"
                        : "bg-primary-fixed text-on-primary-fixed-variant"
                  }`}
                >
                  {isBuiltInDefault
                    ? "Default · Bebas Lokasi"
                    : profile.isAllArea
                      ? "All Area"
                      : `Radius ${profile.radiusMeters ?? 300}m`}
                </span>
              </div>

              {profile.description && (
                <p className="text-xs text-secondary">{profile.description}</p>
              )}

              {!isBuiltInDefault && (
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEdit(profile)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold border border-surface-variant"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Ubah
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDelete(profile)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold border border-rose-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
