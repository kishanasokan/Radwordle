import { notFound } from 'next/navigation';
import FeaturedGame from '@/components/featured/FeaturedGame';
import Button from '@/components/ui/Button';
import { getImageBase } from '@/lib/featured';
import { getAllConditions } from '@/lib/supabase';
import type { FeaturedCase } from '@/types/featured';

interface Options {
  getNotice?: (featuredCase: FeaturedCase) => string | undefined;
  /** Development only: the day to play as. */
  today?: number;
}

/** The page for a case: the game, a 404 when there is no such case yet, or a message when the database can't be reached. */
export async function renderCase(load: () => Promise<FeaturedCase | null>, { getNotice, today }: Options = {}) {
  let featuredCase;
  let conditions;
  try {
    [featuredCase, conditions] = await Promise.all([load(), getAllConditions()]);
  } catch {
    // Already logged. Not thrown, because /featured is also built where there is no database
    return (
      <main
        data-mode="featured"
        className="flex flex-col items-center justify-center gap-4 px-6 text-center text-white"
        style={{ minHeight: 'var(--full-vh)' }}
      >
        <h1 className="font-baloo-2 text-[24px] font-extrabold leading-tight">The Featured Case didn’t load</h1>
        <p className="text-[15px] text-muted">Please try again in a minute.</p>
        <Button href="/">Daily puzzle</Button>
      </main>
    );
  }
  if (!featuredCase) notFound();

  return (
    <FeaturedGame
      key={featuredCase.case_number}
      featuredCase={featuredCase}
      conditions={conditions}
      notice={getNotice?.(featuredCase)}
      imageBase={getImageBase()}
      today={today}
    />
  );
}
