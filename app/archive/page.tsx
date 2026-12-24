import type { Metadata } from 'next';
import ArchiveBrowser from '@/components/ArchiveBrowser';
import { getArchiveCases } from '@/lib/featured';
import { getDayNumber } from '@/lib/gameLogic';
import { IS_REHEARSAL, lastOpenDay } from '@/lib/rehearsal';
import { getLastScheduledDay } from '@/lib/supabase';

// Checked every 60 seconds, as /featured is, so a new case shows within a minute of Sunday midnight Eastern
export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Archive - Radiordle',
  description: 'Play any past Radiordle puzzle or Radiopaedia Featured Case, and see which ones you have solved.',
};

export default async function ArchivePage() {
  const today = getDayNumber();
  // Already logged. Without the cases, the past dailies can still be played
  const cases = await getArchiveCases(lastOpenDay(today)).catch(() => null);
  // Not caught: without it the calendar would end today, and look as if the later puzzles were missing
  const lastDaily = IS_REHEARSAL ? await getLastScheduledDay() : undefined;

  return <ArchiveBrowser cases={cases} builtOn={today} lastDaily={lastDaily} />;
}
