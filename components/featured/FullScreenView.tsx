'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import IconButton from '@/components/ui/IconButton';

interface FullScreenViewProps {
  onClose: () => void;
  /** An expanded viewer. */
  children: ReactNode;
  /** Below the picture, such as buttons for the other pictures. */
  footer?: ReactNode;
}

/**
 * A black screen with one picture on it. The browser's own dialog keeps the keyboard inside, closes
 * on Escape and on Android's back button, and returns to the button that opened it.
 */
export default function FullScreenView({ onClose, children, footer }: FullScreenViewProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
      element.close();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Full screen picture"
      onClose={() => {
        // Not when React's development mode closes it only to open it again
        if (!dialog.current?.open) onClose();
      }}
      className="actual-size fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white animate-backdrop-fade"
    >
      <div className="flex h-full flex-col">
        <div className="relative min-h-0 flex-1">
          {children}
          <IconButton label="Close full screen" onClick={onClose} className="absolute right-2 top-2">
            <X size={22} />
          </IconButton>
        </div>
        {footer}
      </div>
    </dialog>
  );
}
