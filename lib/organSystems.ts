/** The organ systems of the archive (plan §10.2). The puzzle_systems table accepts only these names. */
export const ORGAN_SYSTEMS = ['Chest', 'Cardiovascular', 'Neuro', 'Head and neck', 'GI', 'GU', 'OB/GYN', 'Breast', 'MSK', 'Endocrine'] as const;

export type OrganSystem = (typeof ORGAN_SYSTEMS)[number];
