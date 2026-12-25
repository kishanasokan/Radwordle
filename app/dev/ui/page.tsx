import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import UiGallery from './UiGallery';

export const metadata: Metadata = { title: 'Shared parts', robots: { index: false } };

/** Every shared part in both themes. Development only: a 404 on the live site and on previews. */
export default function DevUiPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <UiGallery />;
}
