import Image from 'next/image';
import type { ComponentProps } from 'react';
import Button from '@/components/ui/Button';

/**
 * "Continue with Google", in Google's colors and words (developers.google.com/identity/branding-guidelines).
 * The logo is cut from Google's own button files. It may not be redrawn or recolored, and an outdated one isn't allowed.
 */
export default function GoogleButton({ isBusy, ...rest }: { isBusy: boolean } & Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <Button
      {...rest}
      size="lg"
      variant="white"
      icon={<Image src="/google-g.png" alt="" width={20} height={20} loading="eager" className="shrink-0" />}
      aria-disabled={isBusy}
    >
      <span className="font-sans font-medium">Continue with Google</span>
    </Button>
  );
}
