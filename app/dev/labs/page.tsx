import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import LabGallery from './LabGallery';
import { SAMPLE_CARDS } from './sampleCards';

export const metadata: Metadata = { title: 'Lab results card', robots: { index: false } };

/** The Featured Case lab card. Development only: a 404 on the live site and on previews. */
export default function DevLabsPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <LabGallery cards={SAMPLE_CARDS} />;
}
