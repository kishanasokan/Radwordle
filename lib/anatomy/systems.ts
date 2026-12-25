import type { AnatomyStructure, BodySystem, Level, ScanType, StructureGroup } from '@/types/anatomy';

/** The body systems that have a badge, in the order they are listed. */
export const BODY_SYSTEMS: BodySystem[] = ['neuro', 'hn', 'card', 'chest', 'gi', 'gu', 'vasc', 'spine', 'msk'];

export type SystemFilter = 'all' | 'major' | BodySystem | 'bone' | 'muscle';

export const SYSTEM_NAMES: Record<SystemFilter, string> = {
  all: 'Everything',
  major: 'Major organs',
  neuro: 'Neuro',
  hn: 'Head and neck',
  card: 'Cardiac',
  chest: 'Chest',
  gi: 'GI',
  gu: 'GU',
  vasc: 'Vascular',
  spine: 'Spine',
  msk: 'MSK',
  bone: 'Bones',
  muscle: 'Muscles',
};

export const SCAN_NAMES: Record<ScanType, string> = { ct: 'CT', mr: 'MRI', xr: 'X-ray', us: 'Ultrasound' };

export const LEVEL_NAMES = ['Pre-med', 'Medical student', 'Resident'] as const;

export interface Filters {
  system: SystemFilter;
  scan: ScanType | 'any';
  level: Level;
}

export const START_FILTERS: Filters = { system: 'all', scan: 'any', level: 1 };

const MSK_GROUPS: StructureGroup[] = ['bone', 'muscle', 'joint'];

/** The badge a group counts for. Major organs has none: its structures belong to other systems too. */
export const systemOfGroup = (group: StructureGroup): BodySystem | null =>
  group === 'major' ? null : MSK_GROUPS.includes(group) ? 'msk' : (group as BodySystem);

/** The one body system a structure counts for, so that a right answer is never counted twice. Null for names that are only typed. */
export function systemOf({ groups }: AnatomyStructure): BodySystem | null {
  for (const group of groups ?? []) {
    const system = systemOfGroup(group);
    if (system) return system;
  }
  return null;
}

/** Whether a structure belongs to a choice in the Body system filter. It can belong to several. */
export const isInSystem = ({ groups = [] }: AnatomyStructure, system: SystemFilter) => groups.some((group) => isGroupIn(group, system));

export const isGroupIn = (group: StructureGroup, system: SystemFilter) => system === 'all' || (system === 'msk' ? MSK_GROUPS.includes(group) : group === system);
