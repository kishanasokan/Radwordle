import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PageHeader from '@/components/PageHeader';
import SavePage from '@/components/sync/SavePage';
import { isGoogleOn } from '@/lib/sync/server/google';
import { isSyncOn } from '@/lib/sync/state';

/** Every player sees something else here, so it isn't for search engines, and not in the sitemap. */
export const metadata: Metadata = {
  title: 'Save progress',
  description: 'Keep your Radiordle streak and stats on every device.',
  alternates: { canonical: '/sync' },
  robots: { index: false },
};

export default function SyncPage() {
  if (!isSyncOn()) notFound();
  return (
    <div className="actual-size text-white">
      <PageHeader />
      {/* The space at the end keeps the cookie banner from covering the last lines */}
      <main className="w-full max-w-[560px] mx-auto px-4 pt-6 sm:px-5 sm:pt-10 pb-28">
        <SavePage hasGoogle={isGoogleOn()} />
      </main>
    </div>
  );
}
