import type { BodyArea, StructureGroup } from '@/types/anatomy';

/** The icons from healthicons.org (CC0), one for each body system and body area. */
export type IconName = StructureGroup | 'msk' | 'all' | `areas/${BodyArea}`;

/** An organ icon in the colour of the text around it. Each is a small file, so pages without one download none. */
export default function AnatomyIcon({ name, size }: { name: IconName; size: number }) {
  const mask = `url(/anatomy/icons/${name}.svg) center / contain no-repeat`;
  return <span aria-hidden="true" className="inline-block shrink-0 bg-current" style={{ width: size, height: size, mask, WebkitMask: mask }} />;
}
