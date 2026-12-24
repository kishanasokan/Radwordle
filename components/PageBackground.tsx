import type { ReactNode } from 'react';

/**
 * PageBackground: a light scan layer for the desktop game pages, so their sides don't look empty.
 * Rulers, R and L, and a short label in each corner, on the flat page colour. A single still layer.
 * Any page under 1330px wide has none. The daily has `PhoneScan` on phones.
 *
 * Its colours follow `data-mode`. `featured` is the Featured Case's version: it starts below the
 * purple sub bar, has no curve because the study boxes are there, and its labels never name a kind
 * of picture, which would be a hint.
 */
interface PageBackgroundProps {
  /** Names the puzzle in the top left corner, such as "Day 360" or "Case 12". */
  label: string;
  featured?: boolean;
}

const TEXT = 'absolute whitespace-nowrap font-mono text-[var(--scan-text)]';

const Side = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className={`${TEXT} top-1/2 text-[17px] font-bold leading-none ${className}`}>{children}</span>
);

export default function PageBackground({ label, featured = false }: PageBackgroundProps) {
  const ruler = `absolute w-3 border-[var(--scan-line)] ${featured ? 'top-[126px] bottom-7' : 'top-[84px] bottom-16'}`;
  const ticks = { background: 'repeating-linear-gradient(180deg, var(--scan-line) 0 1px, transparent 1px 24px)' };
  // On two lines where one would run behind the game: always on the Featured page, and in a low
  // window on the daily. Where even that would reach the game, there are none.
  const corner =
    `${TEXT} flex gap-x-[22px] text-[12px] font-medium leading-[1.6] ` +
    (featured ? 'flex-col max-[1419px]:[@media(min-height:796px)]:hidden' : 'low:flex-col low:max-[1408px]:[@media(min-height:701px)]:hidden');
  const top = featured ? 'top-[122px]' : 'top-[88px]';
  const bottom = featured ? 'bottom-[26px]' : 'bottom-[30px]';

  return (
    <div
      aria-hidden="true"
      data-testid="scan-layer"
      className="actual-size hidden min-[1330px]:block fixed inset-0 overflow-hidden pointer-events-none"
    >
      <div className={`${ruler} left-[26px] border-l`} style={ticks} />
      <div className={`${ruler} right-[26px] border-r`} style={ticks} />
      <div className={`${corner} left-[52px] ${top}`}>
        <span>{label}</span>
        {!featured && <span>Im 1/1</span>}
      </div>
      <div className={`${corner} right-[52px] text-right ${top}`}>
        {!featured && <span>Axial</span>}
        <span>2.0 mm</span>
      </div>
      <div className={`${corner} left-[52px] ${bottom}`}>
        <span>WL 40</span>
        <span>WW 400</span>
      </div>
      <div className={`${corner} right-[52px] text-right ${bottom}`}>
        <span>kVp 120</span>
        <span>mA 200</span>
      </div>
      <Side className="left-[52px]">R</Side>
      <Side className="right-[52px]">L</Side>
      {!featured && (
        <svg viewBox="0 0 800 40" preserveAspectRatio="none" className="absolute left-1/4 bottom-[22px] low:bottom-1.5 w-1/2 h-[26px]">
          <path d="M0 32Q400 2 800 32" fill="none" stroke="var(--scan-line)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </div>
  );
}
