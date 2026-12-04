"use client";

import { useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Expand,
  Loader2,
  Lock,
  RefreshCw,
  SwitchCamera,
} from "lucide-react";
import { PhotoPreviewModal } from "@/components/kurir/PhotoPreviewModal";
import {
  compressImageFileToJpeg,
  formatWibWatermarkTimestamp,
} from "@/lib/image-compression";

export type PhotoCaptureMode = "clock-in" | "clock-out" | "checkpoint";

interface PhotoCaptureCardProps {
  mode: PhotoCaptureMode;
  photoDataUrl: string | null;
  onCapture: (dataUrl: string | null) => void;
  locked?: boolean;
  lockedMessage?: string;
  fileInputTestId?: string;
  captureButtonTestId?: string;
}

export function PhotoCaptureCard({
  mode,
  photoDataUrl,
  onCapture,
  locked = false,
  lockedMessage,
  fileInputTestId = "camera-file-input",
  captureButtonTestId = "capture-selfie-btn",
}: PhotoCaptureCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">(
    mode === "checkpoint" ? "environment" : "user",
  );
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const isCheckpoint = mode === "checkpoint";
  const label =
    mode === "clock-out"
      ? "Foto Clock-Out"
      : mode === "checkpoint"
        ? "Foto Checkpoint"
        : "Foto Clock-In";
  const hint =
    facing === "user"
      ? "Kamera Depan (Selfie)"
      : "Kamera Belakang (Lokasi / Paket)";

  function openCamera() {
    if (processing || locked) return;
    setError(null);
    fileInputRef.current?.click();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setProcessing(true);
    setError(null);
    try {
      const compressed = await compressImageFileToJpeg(file, {
        maxDim: 720,
        watermark: {
          timestampText: formatWibWatermarkTimestamp(),
          logoUrl: "/logo-full.png",
          label,
        },
      });
      onCapture(compressed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memproses foto kamera.",
      );
    } finally {
      setProcessing(false);
    }
  }

  if (locked) {
    return (
      <div
        data-testid="selfie-locked-card"
        className="w-full rounded-2xl bg-surface-container-low border border-dashed border-surface-variant p-5 flex flex-col items-center justify-center gap-2 text-center opacity-80 select-none"
      >
        <div className="w-11 h-11 rounded-2xl bg-surface-container text-secondary flex items-center justify-center">
          <Lock className="w-5 h-5" />
        </div>
        <p className="text-xs font-headline font-bold text-on-surface">
          {label} Terkunci
        </p>
        <p className="text-[11px] leading-snug text-secondary max-w-[260px]">
          {lockedMessage ||
            "Pastikan lokasi GPS sudah sesuai sebelum mengambil foto."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5" data-testid="unified-photo-capture">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture={facing}
        onChange={handleFileChange}
        data-testid={fileInputTestId}
        className="hidden"
        aria-label={`Ambil ${label}`}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-secondary">{hint}</span>
        <button
          type="button"
          onClick={() =>
            setFacing((prev) => (prev === "user" ? "environment" : "user"))
          }
          data-testid="switch-camera-btn"
          className="compact-chip inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-surface-variant text-[11px] font-semibold text-on-surface transition-colors"
        >
          <SwitchCamera className="w-3.5 h-3.5 text-primary" />
          <span>{facing === "user" ? "Kamera Belakang" : "Kamera Depan"}</span>
        </button>
      </div>

      {photoDataUrl ? (
        <div className="relative w-full h-52 rounded-2xl overflow-hidden bg-surface-container-low border border-surface-variant/80 shadow-xs">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            aria-label={`Perbesar ${label}`}
            className="w-full h-full block focus-visible:outline-2 focus-visible:outline-primary"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoDataUrl}
              alt={label}
              data-testid={
                isCheckpoint
                  ? "checkpoint-photo-preview"
                  : "attendance-photo-preview"
              }
              className="w-full h-full object-cover"
            />
          </button>
          <span className="pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600/90 text-white text-[10px] font-bold shadow-sm">
            <CheckCircle2 className="w-3 h-3" />
            Foto Siap
          </span>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            aria-label={`Preview ${label}`}
            className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-slate-950/70 hover:bg-slate-950/90 text-white text-[10px] font-semibold backdrop-blur-xs"
          >
            <Expand className="w-3 h-3" />
            Preview
          </button>
          <button
            type="button"
            onClick={openCamera}
            disabled={processing}
            data-testid={captureButtonTestId}
            aria-label={`Ambil ulang ${label}`}
            className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-950/75 hover:bg-slate-950 text-white text-[11px] font-semibold backdrop-blur-xs disabled:opacity-60"
          >
            <RefreshCw className="w-3 h-3" />
            Ambil Ulang
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={openCamera}
          disabled={processing}
          data-testid={captureButtonTestId}
          aria-label={`Ambil ${label}`}
          className="relative w-full h-52 rounded-2xl overflow-hidden bg-surface-container-low border border-surface-variant/80 hover:border-primary/60 flex flex-col items-center justify-center gap-2 text-center shadow-xs transition-all active:scale-[0.99] disabled:opacity-60"
        >
          <div className="flex flex-col items-center justify-center gap-2 px-4">
            <div className="w-12 h-12 rounded-2xl bg-white border border-surface-variant/70 text-primary flex items-center justify-center shadow-xs">
              {processing ? (
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              ) : (
                <Camera className="w-6 h-6" />
              )}
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-headline font-bold text-on-surface">
                {processing
                  ? "Memproses & Watermark Foto..."
                  : `Ketuk untuk ${label}`}
              </p>
              <p className="text-[11px] text-secondary">
                {isCheckpoint
                  ? "Potret bukti lokasi, penerima, atau titik singgah"
                  : "Ambil foto verifikasi kehadiran langsung dari kamera"}
              </p>
            </div>
          </div>
        </button>
      )}

      {error && (
        <p role="alert" className="text-[11px] font-medium text-red-600">
          {error}
        </p>
      )}

      <PhotoPreviewModal
        open={previewOpen}
        src={photoDataUrl}
        title={label}
        subtitle="Dilengkapi watermark KurirTracker & waktu WIB"
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  );
}
