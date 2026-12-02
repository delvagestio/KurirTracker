"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, RefreshCw } from "lucide-react";

interface CameraSelfieProps {
  mode: "clock-in" | "clock-out";
  courierName: string;
  photoDataUrl: string | null;
  onCapture: (dataUrl: string | null) => void;
}

async function compressImageFileToJpeg(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal membaca gambar dari kamera."));
      el.src = objectUrl;
    });

    const maxDim = 720;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(160, Math.round((img.width || 480) * scale));
    const height = Math.max(160, Math.round((img.height || 640) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Perangkat tidak mendukung pemrosesan gambar.");
    }
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    if (dataUrl.length > 180_000) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.55);
    }
    if (dataUrl.length > 240_000) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.4);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function CameraSelfie({
  mode,
  photoDataUrl,
  onCapture,
}: CameraSelfieProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function openCamera() {
    if (processing) return;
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
      const compressed = await compressImageFileToJpeg(file);
      onCapture(compressed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memproses foto kamera.",
      );
    } finally {
      setProcessing(false);
    }
  }

  const label = mode === "clock-out" ? "Clock-Out Photo" : "Attendance Photo";

  return (
    <div className="space-y-2">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="user"
        onChange={handleFileChange}
        data-testid="camera-file-input"
        className="hidden"
      />

      <button
        type="button"
        onClick={openCamera}
        disabled={processing}
        data-testid="capture-selfie-btn"
        aria-label={photoDataUrl ? "Ambil ulang foto absensi" : "Ambil foto absensi"}
        className="relative w-40 h-48 rounded-2xl overflow-hidden bg-surface-container-low border border-surface-variant/80 hover:border-primary/60 flex flex-col items-center justify-center gap-2 text-center shadow-xs transition-all active:scale-[0.98] disabled:opacity-60"
      >
        {photoDataUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoDataUrl}
              alt={label}
              className="w-full h-full object-cover"
            />
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-slate-950/75 text-white text-[10px] font-semibold backdrop-blur-xs">
              <RefreshCw className="w-3 h-3" />
              Ulangi
            </span>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 px-3">
            <div className="w-10 h-10 rounded-xl bg-white border border-surface-variant/70 text-on-surface flex items-center justify-center shadow-2xs">
              {processing ? (
                <Loader2 className="w-5 h-5 animate-spin text-primary" />
              ) : (
                <Camera className="w-5 h-5" />
              )}
            </div>
            <span className="text-xs font-medium text-secondary">
              {processing ? "Memproses..." : label}
            </span>
          </div>
        )}
      </button>

      {error && (
        <p className="text-[11px] font-medium text-red-600">{error}</p>
      )}
    </div>
  );
}
