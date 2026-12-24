/**
 * The scan layer of the daily game on phones (FEATURED_PLAN.md §11.5), where `PageBackground` has no
 * sides to fill. Rulers with R and L run down the margins, and a CT table with its scale and a few
 * scan settings sits in the space that the hints leave free. It takes no room from the game: once
 * hints need that space the table is gone, so a bubble never cuts it off. A few still elements in
 * `PageBackground`'s colours.
 */
const LABEL = 'font-mono text-[10px] font-medium leading-[1.5] text-[var(--scan-text)] whitespace-nowrap';
const SIDE =
  'absolute top-1/2 -translate-y-1/2 w-3.5 py-1.5 bg-ground font-mono text-[13px] font-bold leading-none ' +
  'text-center text-[var(--scan-text)] group-data-typing/page:hidden';
const RULER = 'absolute top-0 bottom-[94px] w-[7px] border-[var(--scan-line)] bg-no-repeat';

const ticks = (direction: string, gap: number) =>
  `repeating-linear-gradient(${direction}, var(--scan-line) 0 1px, transparent 1px ${gap}px)`;
const rulerTicks = (side: 'left' | 'right') => ({
  background: `${ticks('180deg', 50)} ${side} / 7px 100% no-repeat, ${ticks('180deg', 10)} ${side} / 4px 100% no-repeat`,
});
const SCALE_TICKS = {
  background: `${ticks('90deg', 40)} bottom / 100% 9px no-repeat, ${ticks('90deg', 8)} bottom / 100% 5px no-repeat`,
};

/** Down both margins, from the picture to the guess bar. Goes in the game's column. */
export function PhoneScanRulers() {
  return (
    <div
      aria-hidden="true"
      data-testid="phone-scan-rulers"
      className="sm:hidden absolute inset-0 pointer-events-none group-data-typing/page:hidden"
    >
      <div className={`${RULER} -left-[14px] border-l`} style={rulerTicks('left')} />
      <div className={`${RULER} -right-[14px] border-r`} style={rulerTicks('right')} />
    </div>
  );
}

/** R and L beside the hints, and the table in what is left below them. Goes under the list of bubbles. */
export function PhoneScanSpace({ label }: { label: string }) {
  return (
    <div aria-hidden="true" className="sm:hidden contents pointer-events-none">
      <span className={`${SIDE} left-0.5`}>R</span>
      <span className={`${SIDE} right-0.5`}>L</span>
      {/* The space itself shrinks with every hint. It is invisible, so browsers don't count that as something
          moving on the page. The table in it stays where it is. */}
      <div className="invisible relative flex-1 min-h-0 mx-5 [container-type:size]">
        <div
          data-testid="phone-scan"
          className="visible hidden [@container(min-height:64px)]:flex absolute inset-x-0 bottom-0 items-end justify-between"
        >
          <p className={LABEL}>{label}<br />WL 40<br />WW 400</p>
          {/* A whole number of steps wide, so the scale ends on a tick */}
          <div className="w-[201px] max-[359px]:w-[161px]">
            <svg viewBox="0 0 800 60" preserveAspectRatio="none" className="block w-full h-[18px]">
              <path d="M0 54Q400 2 800 54" fill="none" stroke="var(--scan-text)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="mt-2.5 h-2.5 border-b border-[var(--scan-line)]" style={SCALE_TICKS} />
          </div>
          <p className={`${LABEL} text-right`}>2.0 mm<br />kVp 120<br />mA 200</p>
        </div>
      </div>
    </div>
  );
}
