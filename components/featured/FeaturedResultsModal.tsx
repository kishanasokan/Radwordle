import type { FeaturedCase } from '@/types/featured';
import ModalShell from '../ui/ModalShell';

interface FeaturedResultsModalProps {
  featuredCase: FeaturedCase;
  won: boolean;
  onClose: () => void;
}

/** The end of a case. Only the answer and its credit so far: C12 adds the rest of FEATURED_PLAN.md §6.5. */
export default function FeaturedResultsModal({ featuredCase, won, onClose }: FeaturedResultsModalProps) {
  return (
    <ModalShell onClose={onClose} showClose ariaLabel="Featured Case results" maxWidthClass="max-w-[358px]">
      <div className="flex flex-col items-center gap-[18px] py-2 text-center">
        <div className="flex flex-col gap-3">
          <p className="text-[14px] font-bold leading-none text-[#c9b2f5]">Radiopaedia Featured Case · #{featuredCase.case_number}</p>
          <h2 className="text-[27px] font-extrabold leading-[1.05]">{won ? 'Congratulations!' : 'Game Over'}</h2>
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="font-sans text-[14px] text-muted">The correct answer was</p>
          <p className="text-[23px] font-extrabold leading-[1.15] text-balance text-[#c9b2f5]">{featuredCase.answer.trim()}</p>
          <p className="font-sans text-[12px] italic text-muted">{featuredCase.citation}</p>
        </div>
      </div>
    </ModalShell>
  );
}
