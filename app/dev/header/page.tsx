import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import HeaderGallery from './HeaderGallery';

export const metadata: Metadata = { title: 'Header', robots: { index: false } };

/** The complete header in both themes. Development only: a 404 on the live site and on previews. */
export default function DevHeaderPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <HeaderGallery />;
}
