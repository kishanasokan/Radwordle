'use client';

import { useEffect, useEffectEvent, useRef } from 'react';
import type { FeaturedLinkProps } from '@/hooks/useFeaturedLink';
import type { Prompt } from '@/hooks/useFeaturedPrompts';
import type { CaseIntro } from '@/types/featured';
import Button from '../ui/Button';
import ModalShell from '../ui/ModalShell';
import PreviewStrip from './PreviewStrip';

interface FeaturedPopupProps {
  variant: Prompt;
  intro: CaseIntro;
  /** The way there, with the purple wipe. */
  link: FeaturedLinkProps;
  weeklyStreak: number;
  remindersOff: boolean;
  onToggleReminders: () => void;
  onClose: () => void;
}

const QUIET_LINK = 'min-h-11 px-1 rounded-xl text-muted hover:text-white cursor-pointer touch-manipulation';

/**
 * Tells daily players about the Featured Case, or about this week's case (FEATURED_PLAN.md §6.12).
 * useFeaturedPrompts decides when. It is purple on the daily's navy page, so it brings its own theme.
 * Keep it away from the top of <body>, where that would turn the whole page purple (globals.css).
 */
export default function FeaturedPopup({ variant, intro, link, weeklyStreak, remindersOff, onToggleReminders, onClose }: FeaturedPopupProps) {
  const isFeature = variant === 'feature';
  const title = isFeature ? 'Radiopaedia Featured Case' : 'This week’s Featured Case is here';

  // It opens by itself, so the keyboard and screen readers have to be brought to it
  const heading = useRef<HTMLHeadingElement>(null);
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose();
  });
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  return (
    <div data-mode="featured">
      <ModalShell onClose={onClose} maxWidthClass="max-w-[400px]" ariaLabel={title} flush>
        {intro.strip && <PreviewStrip {...intro.strip} />}
        <div className="flex flex-col gap-3 px-6 pt-[22px] pb-2.5 font-sans">
          {isFeature && <p className="font-bold text-[12px] leading-none tracking-[.6px] uppercase text-[#c9b2f5]">New on Radiordle</p>}
          <h2 ref={heading} tabIndex={-1} className="font-baloo-2 font-extrabold text-[30px] leading-[1.05] text-balance outline-none">
            {title}
          </h2>
          {isFeature ? (
            <>
              <p className="text-[15px] leading-normal text-white/85">
                Each week we feature a full, challenging, real-world case from Radiopaedia. Scroll through the imaging, read the clinical clues, and make your diagnosis in six guesses.
              </p>
              <p className="text-[13px] leading-[1.45] text-muted">
                It runs alongside the daily puzzle with its own stats, so your daily streak isn’t affected.
              </p>
            </>
          ) : (
            <p className="text-[15px] leading-normal text-white/85">
              Case #{intro.case_number} is a new, challenging case from Radiopaedia, with scrollable imaging and clinical clues.
              {weeklyStreak > 0 && (
                <>
                  {' '}
                  You’re on a <span className="whitespace-nowrap">{weeklyStreak}-week</span> streak.
                </>
              )}
            </p>
          )}
          <Button {...link} variant="purple" size="lg" className="mt-1">
            {isFeature ? `Play Featured Case #${intro.case_number}` : `Play Case #${intro.case_number}`}
          </Button>
          <div className={`flex items-center ${isFeature ? 'justify-center' : 'justify-between'}`}>
            <button type="button" onClick={onClose} className={`${QUIET_LINK} font-medium text-[14px]`}>
              Not now
            </button>
            {!isFeature && (
              <button type="button" onClick={onToggleReminders} className={`${QUIET_LINK} text-[13px] underline underline-offset-2`}>
                {remindersOff ? 'Weekly reminders off · Undo' : 'Turn off weekly reminders'}
              </button>
            )}
          </div>
        </div>
      </ModalShell>
    </div>
  );
}
