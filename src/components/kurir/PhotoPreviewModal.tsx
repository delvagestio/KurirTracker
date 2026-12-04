"use client";

import { useEffect } from "react";
import { Loader2, X } from "lucide-react";

interface PhotoPreviewModalProps {
  open: boolean;
  src: string | null;
  title: string;
  subtitle?: string | null;
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
}

export function PhotoPreviewModal({
  open,
  src,
  title,
  subtitle,
  loading = false,
  error = null,
  onClose,
}: PhotoPreviewModalProps) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${title}`}
      data-testid="photo-preview-modal"
      onClick={onClose}
      className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-3xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-white/10">
          <div className="min-w-0">
            <p className="text-xs font-headline font-bold text-white truncate">
              {title}
            </p>
            {subtitle && (
              <p className="text-[11px] text-slate-300 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup preview foto"
            data-testid="photo-preview-close-btn"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-[240px] max-h-[78dvh] bg-black/50 flex items-center justify-center p-3 overflow-auto">
          {loading ? (
            <div className="flex flex-col items-center gap-2 text-slate-200 py-10">
              <Loader2 className="w-7 h-7 animate-spin text-teal-400" />
              <p className="text-xs font-medium">Memuat foto...</p>
            </div>
          ) : error ? (
            <p className="text-xs text-rose-300 text-center px-4 py-8">
              {error}
            </p>
          ) : src ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={src}
              alt={title}
              data-testid="photo-preview-img"
              className="max-w-full max-h-[74dvh] rounded-xl object-contain"
            />
          ) : (
            <p className="text-xs text-slate-300 text-center px-4 py-8">
              Foto tidak tersedia.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
