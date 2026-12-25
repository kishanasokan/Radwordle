import { MAX_GUESSES } from '@/lib/gameLogic';

/**
 * GuessDistribution: how many games were won with each number of guesses, as bars that grow from the
 * left when they appear.
 */
interface GuessDistributionProps {
  distribution: Record<number, number>;
  /** The row to show in green, such as the game just won. */
  highlight?: number | null;
  /** One row for each. The daily's number unless given. */
  maxGuesses?: number;
  /** When the first bar starts to grow, in milliseconds. */
  delay?: number;
}

export default function GuessDistribution({ distribution, highlight, maxGuesses = MAX_GUESSES, delay = 350 }: GuessDistributionProps) {
  const maxCount = Math.max(...Object.values(distribution), 1);

  return (
    <div className="flex flex-col gap-2 sm:gap-[9px] font-sans font-semibold text-[14px] leading-none">
      {Array.from({ length: maxGuesses }, (_, i) => i + 1).map((guesses) => {
        const count = distribution[guesses] || 0;
        return (
          <div key={guesses} className="flex items-center gap-3">
            <span className="w-[9px] text-muted">{guesses}</span>
            <div className="flex-1 h-3.5 rounded-full bg-panel-2 overflow-hidden">
              {count > 0 && (
                <div
                  className={`h-full min-w-3.5 rounded-full origin-left animate-grow ${highlight === guesses ? 'bg-graph-won' : 'bg-graph'}`}
                  style={{ width: `${(count / maxCount) * 100}%`, animationDelay: `${delay + (guesses - 1) * 50}ms` }}
                />
              )}
            </div>
            <span className="min-w-5 text-right">{count}</span>
          </div>
        );
      })}
    </div>
  );
}
