"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

interface MobileBottomSheetProps {
  open?: boolean;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  dismissible?: boolean;
  onClose: () => void;
  children: React.ReactNode;
  testId?: string;
}

/**
 * Mobile bottom sheet berbasis elemen native `<dialog>` (showModal + closedby="any"
 * + fallback pointer outside untuk browser tanpa `closedBy` + scroll containment).
 */
export function MobileBottomSheet({
  open = true,
  title,
  subtitle,
  eyebrow,
  headerExtra,
  footer,
  dismissible = true,
  onClose,
  children,
  testId,
}: MobileBottomSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const closingProgrammaticallyRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      closingProgrammaticallyRef.current = true;
      dialog.close();
      closingProgrammaticallyRef.current = false;
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      if (!closingProgrammaticallyRef.current) {
        onCloseRef.current();
      }
    };

    const handleCancel = (e: Event) => {
      if (!dismissible) {
        e.preventDefault();
      }
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);

    // Fallback light-dismiss untuk browser tanpa dukungan atribut `closedby` (mis. Safari)
    const supportsClosedBy =
      typeof HTMLDialogElement !== "undefined" &&
      "closedBy" in HTMLDialogElement.prototype;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (!dismissible) return;
      pressedOutside = isOutside(e);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!dismissible) return;
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    if (!supportsClosedBy && dismissible) {
      dialog.addEventListener("pointerdown", handlePointerDown);
      dialog.addEventListener("pointerup", handlePointerUp);
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      if (!supportsClosedBy && dismissible) {
        dialog.removeEventListener("pointerdown", handlePointerDown);
        dialog.removeEventListener("pointerup", handlePointerUp);
      }
    };
  }, [dismissible]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      data-testid={testId}
      className="kurir-sheet"
      {...({ closedby: dismissible ? "any" : "none" } as Record<
        string,
        string
      >)}
    >
      <div className="w-full max-w-[430px] mx-auto bg-surface-container-lowest rounded-t-[28px] border-t border-x border-surface-variant/70 shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden">
        {/* Visual drag pill */}
        <div
          aria-hidden="true"
          className="pt-2.5 pb-1 flex justify-center shrink-0"
        >
          <span className="w-10 h-1 rounded-full bg-surface-variant" />
        </div>

        {/* Sticky Sheet Header */}
        <div className="px-4 pt-1 pb-3 border-b border-surface-variant/60 shrink-0 space-y-2.5">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              {eyebrow && (
                <p className="text-[10px] font-semibold uppercase tracking-wider text-secondary">
                  {eyebrow}
                </p>
              )}
              <h2
                id={titleId}
                className="font-headline font-bold text-base text-on-surface leading-snug"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-secondary truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label={`Tutup ${title}`}
              className="w-10 h-10 rounded-xl bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-secondary hover:text-on-surface transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {headerExtra}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4">
          {children}
        </div>

        {/* Optional Sticky Footer */}
        {footer && (
          <div className="px-4 pt-3 safe-bottom border-t border-surface-variant/60 bg-surface-container-lowest shrink-0">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
