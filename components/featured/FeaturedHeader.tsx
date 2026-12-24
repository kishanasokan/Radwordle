import Image from 'next/image';
import type { WipeLinkProps } from '@/hooks/useWipeLink';
import TopBar from '../TopBar';

interface FeaturedHeaderProps {
  caseNumber: number;
  dailyLink: WipeLinkProps;
  onStats: () => void;
  onFeedback: () => void;
}

/** The daily's header with a way back to the daily, and the purple bar that names the case. */
export default function FeaturedHeader({ caseNumber, dailyLink, onStats, onFeedback }: FeaturedHeaderProps) {
  return (
    <>
      <TopBar
        compact
        onStats={onStats}
        onFeedback={onFeedback}
        action={{ ...dailyLink, variant: 'amber', label: 'Daily puzzle', shortLabel: 'Daily' }}
      />
      <h1 className="actual-size shrink-0 flex items-center justify-center gap-2 h-[26px] sm:h-9 bg-case-bar text-white font-baloo-2 font-bold text-[13px] sm:text-[15px]">
        {/* The mark is dark at the bottom, so it needs the white tile to show on purple */}
        <span className="flex items-center justify-center size-[18px] sm:size-6 rounded-[5px] bg-white">
          <Image src="/radiopaedia-mark.png" alt="" width={73} height={90} className="h-[14px] sm:h-[19px] w-auto" />
        </span>
        Radiopaedia Featured Case · #{caseNumber}
      </h1>
    </>
  );
}
