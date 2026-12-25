import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AnatomyViewerDemo from './AnatomyViewerDemo';

export const metadata: Metadata = { title: 'Anatomy highlights', robots: { index: false } };

/** Every mark of the library on this computer, in the viewer. Development only: a 404 on the live site and on previews. */
export default function DevAnatomyPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <AnatomyViewerDemo base="/dev/anatomy/files" />;
}
