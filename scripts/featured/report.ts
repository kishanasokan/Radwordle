import type { LoadedCase, LoadedPuzzles } from './loadPuzzles';

const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;

function statusOf(item: LoadedCase): string {
  if (item.ready) return 'ready';
  return item.problems.some((problem) => problem.level === 'error') ? 'NOT READY' : 'images missing';
}

/** One line per case, with anything to correct listed under it, then the totals. */
export function formatReport(cases: LoadedCase[], warnings: LoadedPuzzles['warnings'] = []): string {
  const lines: string[] = [];
  for (const item of cases) {
    lines.push(`${item.name}  ${statusOf(item).padEnd(14)}  ${item.title}`.trimEnd());
    for (const { level, field, message } of item.problems) {
      lines.push(`    ${level.padEnd(7)}  ${field ? `${field}: ` : ''}${message}`);
    }
  }
  if (warnings.length > 0) lines.push('', ...warnings.map((warning) => `warning  ${warning}`));

  const statuses = cases.map(statusOf);
  const pictures = cases.flatMap((item) => item.puzzle?.series ?? []);
  const withSkips = pictures.filter((picture) => picture.skip_slices.length > 0);
  const skipped = withSkips.reduce((total, picture) => total + picture.slices - picture.slices_kept, 0);
  lines.push(
    '',
    `${count(cases.length, 'puzzle')}: ${statuses.filter((status) => status === 'ready').length} ready, ` +
      `${statuses.filter((status) => status === 'images missing').length} with images missing, ` +
      `${statuses.filter((status) => status === 'NOT READY').length} with mistakes.`,
    `${count(pictures.length, 'picture')}. ${count(withSkips.length, 'series', 'series')} with skipped slices, ${count(skipped, 'image')} in total.`,
  );
  return lines.join('\n');
}
