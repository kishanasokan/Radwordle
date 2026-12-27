import type { BodySystem } from '@/types/anatomy';
import { structureOf, type Library } from './library';
import type { Counts } from './storage';
import { BODY_SYSTEMS, systemOf } from './systems';

/** 0 is no badge yet, then bronze, silver and gold. */
export type Tier = 0 | 1 | 2 | 3;
export const TIER_NAMES = ['No badge', 'Bronze', 'Silver', 'Gold'] as const;

/**
 * The right answers that earn bronze, silver and gold, for a body system with as many marks as planned
 * (ANATOMY_PLAN.md §3, Counts and badges).
 */
const FULL: Record<BodySystem, { marks: number; goals: [bronze: number, silver: number, gold: number] }> = {
  neuro: { marks: 180, goals: [50, 300, 1000] },
  msk: { marks: 160, goals: [50, 300, 1000] },
  gi: { marks: 140, goals: [40, 240, 800] },
  chest: { marks: 100, goals: [30, 180, 600] },
  hn: { marks: 100, goals: [30, 180, 600] },
  vasc: { marks: 100, goals: [30, 180, 600] },
  spine: { marks: 90, goals: [25, 150, 500] },
  gu: { marks: 80, goals: [25, 140, 450] },
  card: { marks: 50, goals: [15, 90, 300] },
};

/**
 * The goals of a body system. With fewer marks than planned they go down by the same rule.
 *
 * Before opening (A15), write the numbers of the final library here instead: a badge may never be taken
 * away, so they can't move with the library afterwards.
 */
export function goalsOf(system: BodySystem, marks: number): [number, number, number] {
  const { marks: planned, goals } = FULL[system];
  if (marks >= planned) return goals;
  const [bronze, silver, gold] = goals.map((goal) => Math.round((goal * marks) / planned / 5) * 5);
  // Never two badges at once, however small the body system is
  return [Math.max(5, bronze), Math.max(10, silver), Math.max(15, gold)];
}

export interface Progress {
  system: BodySystem;
  /** Right answers: always the sum of the counts of its structures. */
  right: number;
  tier: Tier;
  /** The next badge and the right answers it takes. Null after gold. */
  next: { tier: Tier; goal: number } | null;
}

export type AllProgress = Record<BodySystem, Progress>;

export function getProgress(library: Library, counts: Counts): AllProgress {
  const totals = Object.fromEntries(BODY_SYSTEMS.map((system) => [system, { right: 0, marks: 0 }])) as Record<BodySystem, { right: number; marks: number }>;
  for (const structure of library.structures.values()) {
    const system = systemOf(structure);
    if (system) totals[system].right += counts[structure.id]?.[1] ?? 0;
  }
  for (const mark of library.marks) totals[systemOf(structureOf(library, mark))!].marks++;

  const entries = BODY_SYSTEMS.map((system): [BodySystem, Progress] => {
    const { right, marks } = totals[system];
    const goals: number[] = goalsOf(system, marks);
    const tier = goals.filter((goal) => right >= goal).length as Tier;
    return [system, { system, right, tier, next: goals[tier] === undefined ? null : { tier: (tier + 1) as Tier, goal: goals[tier] } }];
  });
  return Object.fromEntries(entries) as AllProgress;
}
