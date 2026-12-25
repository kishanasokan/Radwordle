import type { AnatomyFiles } from './files';

const count = (values: string[]) => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([value, times]) => `${value} ${times}`).join(', ');
};

/** What must be put right, and what the library would hold. */
export function formatReport({ names, sets, scans, problems }: AnatomyFiles): string {
  const systems = new Map(names.map((entry) => [entry.id, entry.body_systems[0]]));
  const marks = scans.flatMap((entry) => entry.marks);
  return [
    ...problems,
    ...(problems.length > 0 ? [''] : []),
    `${problems.length === 0 ? 'Ready' : `NOT READY, ${problems.length} to put right`}: ${marks.length} marks of ${new Set(marks.map((mark) => mark.name_id)).size} structures in ${scans.length} scans.`,
    `Scans: ${count(scans.map(({ scan }) => scan.modality))}`,
    `Sets: ${sets.length}`,
    `Marks: ${count(marks.map((mark) => systems.get(mark.name_id) ?? 'unknown'))}`,
  ].join('\n');
}
