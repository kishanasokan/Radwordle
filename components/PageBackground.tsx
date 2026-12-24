import type { ReactNode } from 'react';

/**
 * PageBackground: a light scan layer for the desktop daily page, so its sides don't look empty.
 * A ruler down each side, R and L, one short label in each corner and one faint curve, on the flat
 * page colour. A single still layer. Every other page, and any page under 1330px wide, has none.
 */
const LINE = 'rgba(150, 185, 255, 0.2)';
const TEXT = 'absolute whitespace-pre font-mono text-[rgba(170,200,255,0.34)]';

const Ruler = ({ className }: { className: string }) => (
  <div
    className={`absolute top-[84px] bottom-[64px] w-3 ${className}`}
    style={{
      borderColor: LINE,
      background: `repeating-linear-gradient(180deg, ${LINE} 0 1px, transparent 1px 24px)`,
    }}
  />
);

const Label = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className={`${TEXT} text-[12px] font-medium leading-[1.6] ${className}`}>{children}</span>
);

const Side = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className={`${TEXT} top-1/2 text-[17px] font-bold leading-none ${className}`}>{children}</span>
);

/** `day` is the number players see, so it starts at 1. */
export default function PageBackground({ day }: { day: number }) {
  return (
    <div
      aria-hidden="true"
      data-testid="scan-layer"
      className="actual-size hidden min-[1330px]:block fixed inset-0 overflow-hidden pointer-events-none"
    >
      <Ruler className="left-[26px] border-l" />
      <Ruler className="right-[26px] border-r" />
      <Label className="left-[52px] top-[88px]">{`Day ${day}   Im 1/1`}</Label>
      <Label className="right-[52px] top-[88px]">{'Axial   2.0 mm'}</Label>
      <Label className="left-[52px] bottom-[30px]">{'WL 40   WW 400'}</Label>
      <Label className="right-[52px] bottom-[30px]">{'kVp 120   mA 200'}</Label>
      <Side className="left-[52px]">R</Side>
      <Side className="right-[52px]">L</Side>
      <svg viewBox="0 0 800 40" preserveAspectRatio="none" className="absolute left-1/4 bottom-[22px] w-1/2 h-[26px]">
        <path d="M0 32Q400 2 800 32" fill="none" stroke={LINE} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
