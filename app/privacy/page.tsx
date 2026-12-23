import type { Metadata } from 'next';
import Link from 'next/link';
import PlainBackground from '@/components/PlainBackground';
import PrivacyPolicyContent from '@/components/PrivacyPolicyContent';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What Radiordle saves in your browser, what it sends to its database, and how to have it deleted.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen-safe relative overflow-x-hidden" style={{ minHeight: 'var(--full-vh)' }}>
      <PlainBackground />

      <div className="relative z-10 mx-auto w-full max-w-2xl px-4 pt-4 sm:pt-6 pb-28">
        <Link
          href="/"
          prefetch={false}
          className="inline-flex items-center gap-2 px-4 py-2 text-white rounded-xl font-baloo-2 font-bold bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] transition-colors"
        >
          <span aria-hidden="true">←</span>
          Back to Game
        </Link>

        <main className="mt-6 rounded-2xl p-6 sm:p-7 bg-white/[0.06] border border-white/10">
          <h1 className="text-3xl text-white font-baloo-2 font-bold mb-1">Privacy Policy</h1>
          <PrivacyPolicyContent headingLevel="h2" />
        </main>
      </div>
    </div>
  );
}
