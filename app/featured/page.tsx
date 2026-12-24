import type { Metadata } from 'next';
import { getLatestCase } from '@/lib/featured';
import { getDayNumber, isFeaturedLive } from '@/lib/gameLogic';
import { renderCase } from './renderCase';

// Checked every 60 seconds, so a new case shows within a minute of Sunday midnight Eastern
export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Radiopaedia Featured Case',
  description: 'A full, real-world radiology case every week. Scroll through the imaging, read the clues and make your diagnosis in six guesses.',
  alternates: { canonical: '/featured' },
  // The browser's own bar matches the purple header
  other: { 'theme-color': '#1d1238' },
};

/** This week's Featured Case, or the last one when no case came out this Sunday. */
export default async function FeaturedPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  // ?day=N plays another day, in development only. Reading the address would stop the live page from being cached.
  const day = process.env.NODE_ENV === 'production' ? undefined : (await searchParams).day;
  const today = day ? Number(day) : getDayNumber();

  return renderCase(() => getLatestCase(today), {
    getNotice: ({ release_day }) => (isFeaturedLive(release_day, today) ? undefined : 'New case on Sunday'),
    // Otherwise the player's device says which day it is, because this page can have been made earlier
    today: day ? today : undefined,
  });
}
