import type { Metadata } from 'next';
import PageHeader from '@/components/PageHeader';
import PrivacyPolicyContent from '@/components/PrivacyPolicyContent';
import Panel from '@/components/ui/Panel';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What Radiordle saves in your browser, what it sends to its database, and how to have it deleted.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <div className="actual-size text-white">
      <PageHeader />
      {/* The space at the end keeps the cookie banner from covering the last lines */}
      <main className="w-full max-w-[680px] mx-auto px-4 pt-5 sm:px-5 sm:pt-8 pb-28">
        <Panel card className="p-5 sm:p-7">
          <h1 className="mb-1.5 font-baloo-2 font-extrabold text-[27px] sm:text-[32px] leading-[1.05]">Privacy Policy</h1>
          <PrivacyPolicyContent headingLevel="h2" />
        </Panel>
      </main>
    </div>
  );
}
