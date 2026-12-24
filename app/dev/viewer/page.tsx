import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ViewerDemo from './ViewerDemo';

export const metadata: Metadata = { title: 'Image viewer', robots: { index: false } };

/** The Featured Case image viewer. Development only: a 404 on the live site and on previews. */
export default function DevViewerPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <ViewerDemo imageBase="/dev/viewer/images" />;
}
