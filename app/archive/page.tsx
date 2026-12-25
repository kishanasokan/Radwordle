import type { Metadata } from 'next';
import ArchiveBrowser from '@/components/ArchiveBrowser';
import { getArchiveCases } from '@/lib/featured';
import { getDayNumber } from '@/lib/gameLogic';

// Checked every 60 seconds, as /featured is, so a new case shows within a minute of Sunday midnight Eastern
export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Archive - Radiordle',
  description: 'Play any past Radiordle puzzle or Radiopaedia Featured Case, and see which ones you have solved.',
};

export default async function ArchivePage() {
  const today = getDayNumber();
  // Already logged. Without the cases, the past dailies can still be played
  const cases = await getArchiveCases(today).catch(() => null);

  return <ArchiveBrowser cases={cases} builtOn={today} />;
}
