import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SyncTester from './SyncTester';

export const metadata: Metadata = { title: 'Sync', robots: { index: false } };

/**
 * Connects and disconnects this browser, until the real page is there (S04). Development only: a 404 on
 * the live site and on previews.
 */
export default function DevSyncPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <SyncTester />;
}
