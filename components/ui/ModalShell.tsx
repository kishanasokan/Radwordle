'use client';

import { ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';
import IconButton from './IconButton';

/**
 * ModalShell: the frame of every popup. A flat panel with a 2px border over a dimmed page. Sizes
 * inside are final on-screen sizes, whatever the page zoom.
 *
 * The panel scrolls its own overflow, and the close button stays in its corner. Clicking the backdrop closes; clicks inside the panel don't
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
  /** No space around the contents, for a picture that reaches the edges. The contents bring their own. */
  flush?: boolean;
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
  flush = false,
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
      className={
        'actual-size fixed inset-0 z-[120] flex items-center justify-center px-4 bg-scrim animate-backdrop-fade ' +
        'pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]'
      }
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className={`relative flex w-full max-h-full ${maxWidthClass} rounded-[22px] border-2 border-line bg-bar text-white overflow-hidden font-baloo-2 animate-rise`}
        onClick={(e) => e.stopPropagation()}
      >
        {showClose && (
          <IconButton plain label="Close" onClick={onClose} className="absolute top-1.5 right-1.5 z-10 bg-bar">
            <X size={22} />
          </IconButton>
        )}
        <div className={`flex-1 min-w-0 overflow-y-auto overscroll-contain ${flush ? '' : 'px-5 py-7 sm:px-10 sm:py-9 sm:low:py-6'}`}>{children}</div>
      </div>
    </div>
  );
}
