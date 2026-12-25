/** The organ systems of the archive (plan §10.2). The puzzle_systems table accepts only these names. */
export const ORGAN_SYSTEMS = ['Chest', 'Cardiovascular', 'Neuro', 'Head and neck', 'GI', 'GU', 'OB/GYN', 'Breast', 'MSK', 'Endocrine'] as const;

export type OrganSystem = (typeof ORGAN_SYSTEMS)[number];

/** "GI puzzle", "chest puzzle", or just "puzzle", for the middle of a sentence. */
export const puzzleOf = (system: OrganSystem | null): string =>
  !system ? 'puzzle' : `${/^[A-Z]{2}/.test(system) ? system : system.toLowerCase()} puzzle`;
