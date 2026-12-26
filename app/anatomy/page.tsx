import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AnatomyApp from '@/components/anatomy/AnatomyApp';
import { findLibrary } from '@/lib/anatomy/source';
import { getNewestCase } from '@/lib/featured';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Learn Anatomy',
  description: 'Name the highlighted structure on real CT, MRI and X-ray scans. Practice at your own pace.',
  alternates: { canonical: '/anatomy' },
  // The browser's own bar matches the red header
  other: { 'theme-color': '#cf2439' },
};

/** Learn Anatomy. A 404 until the site has a library. */
export default async function AnatomyPage() {
  const [source, newestCase] = await Promise.all([findLibrary(), getNewestCase()]);
  if (!source) notFound();
  return <AnatomyApp source={source} newestCase={newestCase} />;
}
