import Image from 'next/image';
import type { ComponentProps } from 'react';

/**
 * "Continue with Google" by Google's own rules (developers.google.com/identity/branding-guidelines): their
 * colors, outline, font and spacing, at 1.2 times the size, so it is as high as the site's large buttons.
 * The logo is cut from Google's button files. It may not be redrawn or recolored, and an outdated one isn't allowed.
 */
export default function GoogleButton({ isBusy, className = '', ...rest }: { isBusy: boolean } & Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <button
      type="button"
      {...rest}
      aria-disabled={isBusy}
      className={
        'flex items-center justify-center gap-3 h-12 px-3.5 rounded-xl border border-[#747775] bg-white hover:bg-[#f2f2f2] ' +
        "font-[family-name:'Google_Sans',sans-serif] font-medium text-[17px] leading-6 text-[#1f1f1f] whitespace-nowrap " +
        `cursor-pointer select-none touch-manipulation aria-disabled:opacity-50 aria-disabled:pointer-events-none ${className}`
      }
    >
      <Image src="/google-g.png" alt="" width={24} height={24} loading="eager" className="shrink-0" />
      Continue with Google
    </button>
  );
}
