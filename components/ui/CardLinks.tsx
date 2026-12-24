import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

interface CardLinksProps {
  links: { label: string; href: string; color: 'amber' | 'purple' }[];
}

/**
 * CardLinks: where to go next, as quiet text links under a thin line at the end of a results card
 * (FEATURED_PLAN.md §6.5, §6.10). The pages behind them load only when a link is used.
 */
export default function CardLinks({ links }: CardLinksProps) {
  return (
    <nav aria-label="More to play" className="flex justify-center gap-8 pt-1.5 border-t-2 border-bar-line">
      {links.map(({ label, href, color }) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          className={`flex items-center gap-[7px] min-h-11 rounded-lg font-baloo-2 font-bold text-[16px] hover:brightness-110 touch-manipulation ${color === 'amber' ? 'text-amber' : 'text-[#c9b2f5]'}`}
        >
          {label}
          <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}
