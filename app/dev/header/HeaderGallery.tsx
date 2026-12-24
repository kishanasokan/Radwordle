'use client';

import TopBar from '@/components/TopBar';

const nothing = () => {};

/**
 * The header with its longest labels, in both themes, so its layout can be checked at every width.
 */
export default function HeaderGallery() {
  return (
    <main className="space-y-[400px] pb-[400px]">
      <TopBar
        onStats={nothing}
        onFeedback={nothing}
        action={{ href: '#', variant: 'purple', label: 'Featured Case #12', shortLabel: 'Featured', dot: 'not played yet' }}
      />
      <div data-mode="featured">
        <TopBar
          onStats={nothing}
          onFeedback={nothing}
          action={{ href: '/', variant: 'amber', label: 'Daily puzzle', shortLabel: 'Daily' }}
        />
      </div>
    </main>
  );
}
