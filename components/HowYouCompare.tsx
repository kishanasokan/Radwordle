import type { Statistics } from '@/lib/localStorage';
import StatRow from './ui/StatRow';

/** Whole-number win percentage. */
export function winRate({ gamesPlayed, gamesWon }: Statistics) {
  return gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 100) : 0;
}

/** Average number of guesses, counting wins only. 0 without any. */
function averageGuesses({ guessDistribution }: Statistics) {
  let guesses = 0;
  let wins = 0;
  for (const [guessCount, count] of Object.entries(guessDistribution)) {
    guesses += parseInt(guessCount) * count;
    wins += count;
  }
  return wins > 0 ? guesses / wins : 0;
}

/** Average seconds per guess. 0 before the first one. */
function averageTime({ totalGuessTime = 0, totalGuessCount = 0 }: Statistics) {
  return totalGuessCount > 0 ? totalGuessTime / totalGuessCount : 0;
}

interface HowYouCompareProps {
  stats: Statistics;
  /** The share of players this player beat, or null while it isn't known. */
  percentileBeat: number | null;
  /** What the comparison is about: "on this puzzle". */
  basis: string;
  /** Shown while there is no percentile. */
  placeholder: string;
}

/** HowYouCompare: the player next to everyone else, in a box of its own in the results card and the stats popup. */
export default function HowYouCompare({ stats, percentileBeat, basis, placeholder }: HowYouCompareProps) {
  const guesses = averageGuesses(stats);
  const seconds = averageTime(stats);

  return (
    <section className="flex flex-col items-center gap-2.5 sm:low:gap-2 p-3 sm:low:py-2.5 rounded-2xl border-2 border-line bg-panel-2 text-center font-sans">
      <h3 className="font-baloo-2 font-bold text-[16px] leading-none text-muted">How You Compare</h3>
      {percentileBeat !== null ? (
        <div>
          <p className="font-baloo-2 font-extrabold text-[26px] sm:text-[30px] leading-[1.1] text-amber">Top {100 - percentileBeat}%</p>
          <p className="text-[15px] leading-[1.4] text-white/85 text-balance">
            You beat <strong className="text-white">{percentileBeat}%</strong> of players {basis}
          </p>
        </div>
      ) : (
        <p className="text-[14px] text-muted">{placeholder}</p>
      )}
      <StatRow
        small
        stats={[
          { label: 'Win Rate', value: `${winRate(stats)}%` },
          { label: 'Avg Guess #', value: guesses > 0 ? guesses.toFixed(1) : '-' },
          { label: 'Avg Time', value: seconds > 0 ? `${seconds.toFixed(1)}s` : '-' },
        ]}
      />
    </section>
  );
}
