import type { FeaturedSeries } from '@/types/featured';

/**
 * The only place that builds the addresses of Featured Case images. The site never lists a folder:
 * the database holds each picture's folder and how many images it has (plan §5.1).
 */

export const IMAGE_BASE = 'https://images.radiordle.org';

/** Image `i` of a picture, counted from 0 to slice_count - 1. */
export const sliceUrl = (prefix: string, i: number, base = IMAGE_BASE) => `${base}/${prefix}/${String(i).padStart(4, '0')}.webp`;

export const thumbUrl = (prefix: string, base = IMAGE_BASE) => `${base}/${prefix}/thumb.webp`;

/** The moving strip for the popups: square frames side by side, so width / height is their number. */
export const previewUrl = (previewPath: string, base = IMAGE_BASE) => `${base}/${previewPath}`;

/** The image a picture opens on, counted from 0. */
export const startIndex = ({ slice_count, start_slice }: Pick<FeaturedSeries, 'slice_count' | 'start_slice'>) =>
  start_slice ?? Math.floor(slice_count / 2);

/** The picture the popup strip shows: the first stack on stage 0, or else the first picture there. */
export function previewPicture<Picture extends Pick<FeaturedSeries, 'kind' | 'stage_order'>>(series: Picture[]): Picture | undefined {
  const open = series.filter((picture) => picture.stage_order === 0);
  return open.find((picture) => picture.kind === 'stack') ?? open[0];
}
