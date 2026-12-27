import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AnatomyApp from '@/components/anatomy/AnatomyApp';
import { findLibrary } from '@/lib/anatomy/source';
import { getNewestCase } from '@/lib/featured';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Play a friend · Learn Anatomy',
  description: 'Your friend wants to see who knows more anatomy. Name the highlighted structure first.',
  robots: { index: false },
  other: { 'theme-color': '#cf2439' },
};

/** A friend's link to a match in Learn Anatomy (ANATOMY_PLAN.md §8). */
export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const [{ code }, source, newestCase] = await Promise.all([params, findLibrary(), getNewestCase()]);
  if (!source) notFound();
  return <AnatomyApp source={source} newestCase={newestCase} invite={code.toUpperCase()} />;
}
