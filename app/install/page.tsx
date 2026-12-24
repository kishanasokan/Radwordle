import type { Metadata } from 'next';
import InstallScreen from '@/components/InstallScreen';
import PageHeader from '@/components/PageHeader';

export const metadata: Metadata = {
  title: 'Install - Radiordle',
  description: 'Add Radiordle to your home screen for a full-screen, app-like experience on iOS Safari and Android Chrome.',
};

export default function InstallPage() {
  return (
    <div className="actual-size text-white">
      <PageHeader />
      <InstallScreen />
    </div>
  );
}
