import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import FeaturedShell from '@/components/featured/FeaturedShell';
import { getLiveCase } from '@/lib/featured';
import { getDayNumber } from '@/lib/gameLogic';

export const metadata: Metadata = {
  title: 'Radiopaedia Featured Case',
  // The browser's own bar matches the purple header
  other: { 'theme-color': '#1d1238' },
};

/**
 * This week's Featured Case. Only the page frame so far: the game goes inside it in C09. Development
 * only until then, so nobody can open an unfinished page on the live site or on a preview.
 */
export default async function FeaturedPage() {
  if (process.env.NODE_ENV === 'production') notFound();

  const liveCase = await getLiveCase(getDayNumber());
  if (!liveCase) notFound();
  return <FeaturedShell caseNumber={liveCase.case_number} />;
}
