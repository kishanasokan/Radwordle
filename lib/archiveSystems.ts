import { getDayNumber } from './gameLogic';
import { readFinishedDays } from './archive';
import { lastOpenDay } from './rehearsal';
import { ORGAN_SYSTEMS, type OrganSystem } from './organSystems';

/**
 * Organ systems and random puzzles in the archive (FEATURED_PLAN.md §10).
 *
 * A system is a hint. So the list is only fetched in the browser, never by a page on the server, where
 * it would end up in the page source.
 */

/** The systems of each past day. A day whose puzzle has none is left out. */
export type DaySystems = ReadonlyMap<number, readonly OrganSystem[]>;

// Kept while the site is open, for the way back from a puzzle and for the results card. Not saved.
let loaded: { today: number; systems: DaySystems } | null = null;
let chosen: OrganSystem | null = null;

/** Undefined until they are loaded. */
export const getDaySystems = (): DaySystems | undefined => loaded?.systems;

/** The system that the player chose in the archive. */
export const getChosenSystem = () => chosen;
export const setChosenSystem = (system: OrganSystem | null) => void (chosen = system);

// Supabase returns at most 1,000 rows per request and leaves out the rest without an error.
const PAGE_SIZE = 1000;

/** Fetches the list once a day. Throws when it can't be read. */
export async function loadDaySystems(today: number): Promise<DaySystems> {
  if (loaded?.today === today) return loaded.systems;

  // The archive itself doesn't wait for the database client
  const { supabase } = await import('./supabase');
  const systems = new Map<number, OrganSystem[]>();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .rpc('archive_systems', {}, { get: true })
      .order('day_number')
      .order('system')
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;

    const rows = data as { day_number: number; system: OrganSystem }[];
    for (const { day_number: day, system } of rows) {
      // The database's clock can be ahead of the player's
      if (day !== today && day < lastOpenDay(today)) systems.set(day, [...(systems.get(day) ?? []), system]);
    }
    if (rows.length < PAGE_SIZE) break;
  }
  loaded = { today, systems };
  return systems;
}

export type SystemProgress = ReadonlyMap<OrganSystem, { finished: number; total: number }>;

/** How many days each system has, and how many of them are finished. All zero until the list is loaded. */
export function countBySystem(systems: DaySystems | undefined, finished: Pick<ReadonlySet<number>, 'has'>): SystemProgress {
  const counts = new Map(ORGAN_SYSTEMS.map((system) => [system, { finished: 0, total: 0 }]));
  systems?.forEach((names, day) => {
    for (const name of names) {
      const count = counts.get(name)!;
      count.total += 1;
      if (finished.has(day)) count.finished += 1;
    }
  });
  return counts;
}

/** The past days, never today, that the player hasn't finished. With a system, only its days. */
export function getUnfinishedDays(
  today: number,
  finished: Pick<ReadonlySet<number>, 'has'>,
  system: OrganSystem | null,
  systems: DaySystems | undefined
): number[] {
  return Array.from({ length: Math.max(today, 0) }, (_, day) => day).filter(
    (day) => !finished.has(day) && (!system || systems?.get(day)?.includes(system))
  );
}

/** One of the unfinished days of the chosen system, each as likely as the others. Null when none are left. */
export function pickRandomDay(): number | null {
  const today = getDayNumber();
  const days = getUnfinishedDays(today, readFinishedDays(today), chosen, loaded?.systems);
  return days[Math.floor(Math.random() * days.length)] ?? null;
}
