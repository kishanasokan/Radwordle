'use client';

import { ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';
import IconButton from './IconButton';

/**
 * ModalShell: the frame shared by the Results, Stats and Feedback modals. A flat panel with a 2px
 * border over a dimmed page.
 *
 * The panel scrolls its own overflow. Clicking the backdrop closes; clicks inside the panel don't
 * propagate. Body scroll is locked while mounted (the shell only mounts when a modal is open), so
 * individual modals don't need their own lock effect.
 */
interface ModalShellProps {
  onClose: () => void;
  children: ReactNode;
  /** Tailwind max-width class controlling panel width (default `max-w-[460px]`). */
  maxWidthClass?: string;
  /** Show the close (X) button in the top-right corner. */
  showClose?: boolean;
  /** Accessible label for the dialog when there's no visible labelled heading. */
  ariaLabel?: string;
  /** Optional test id applied to the backdrop element. */
  testId?: string;
}

export default function ModalShell({
  onClose,
  children,
  maxWidthClass = 'max-w-[460px]',
  showClose = false,
  ariaLabel,
  testId,
}: ModalShellProps) {
  // Lock background scroll while the modal is mounted.
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  return (
    <div
      data-testid={testId}
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-scrim animate-backdrop-fade"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className={`relative w-full ${maxWidthClass} rounded-[22px] border-2 border-line bg-bar text-white p-5 sm:p-7 overflow-y-auto max-h-[92vh] font-baloo-2 animate-rise`}
        onClick={(e) => e.stopPropagation()}
      >
        {showClose && (
          <IconButton plain label="Close" onClick={onClose} className="absolute top-2 right-2 z-10">
            <X size={22} />
          </IconButton>
        )}
        {children}
      </div>
    </div>
  );
}
