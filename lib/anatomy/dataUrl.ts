import { IMAGE_BASE } from '../featuredImages';

/**
 * The address of a JSON file of the library. A browser may show the image storage's pictures on this site, but not
 * read other files from it, so those come through this site (`rewrites` in next.config.ts).
 */
export const dataUrl = (base: string, path: string) =>
  base === IMAGE_BASE && typeof window !== 'undefined' ? path.replace(/^anatomy\//, '/anatomy-files/') : `${base}/${path}`;
