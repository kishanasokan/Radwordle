import { makeJudge } from '@/lib/anatomy/judge';
import type { AnatomyStructure } from '@/types/anatomy';

/**
 * Types every name as an answer. Each one must be right for its own structure, and each name on a close list
 * must be yellow, unless the structure has that name too. Returns what a player would get wrongly.
 */
export function checkNames(structures: AnatomyStructure[]): string[] {
  const judge = makeJudge(structures);
  const byId = new Map(structures.map((structure) => [structure.id, structure]));
  const problems: string[] = [];
  for (const { id, name, also, close, groups } of structures) {
    if (!groups) continue; // Only typed, never the answer
    for (const typed of [name, ...also]) {
      const { result } = judge(id, typed);
      if (result !== 'right') problems.push(`${name}: typing "${typed}" is ${result}, and must be right`);
    }
    for (const [other] of close) {
      const typed = byId.get(other)!.name;
      // "Eye" is a name of the globe and of a region. Then it is right
      if ([name, ...also].some((own) => own.toLowerCase() === typed.toLowerCase())) continue;
      const { result } = judge(id, typed);
      if (result !== 'close') problems.push(`${name}: typing "${typed}" is ${result}, and must be close`);
    }
  }
  return problems;
}
