'use client';

import ModeButton from '@/components/ModeButton';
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
        mode={<ModeButton current="daily" featured={{ href: '#' }} dot="not played yet" streak={123} />}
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
