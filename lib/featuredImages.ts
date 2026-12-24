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

// How a picture's label starts, and what the popups call it
const MODALITIES: [RegExp, string][] = [
  [/^x-?r/i, 'X-ray'],
  [/^ct\b/i, 'CT'],
  [/^mr/i, 'MRI'],
  [/^ultrasound/i, 'ultrasound'],
  [/^fluoroscopy/i, 'fluoroscopy'],
];
const NUMBERS = ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

function describeKind({ label, kind }: Pick<FeaturedSeries, 'label' | 'kind'>): string {
  if (kind === 'pathology') return 'pathology slide';
  if (kind === 'gross') return 'specimen photo';
  // Any other label is left out, because it can name what the picture shows ("Ulcer on the duodenal wall")
  const modality = MODALITIES.find(([start]) => start.test(label))?.[1];
  if (kind === 'stack') return `${modality ?? 'image'} series`;
  if (!modality) return 'image';
  return modality === 'X-ray' ? modality : `${modality} image`;
}

/**
 * The pictures open from the start, in words: "an X-ray and two CT series". Those that are still
 * locked aren't mentioned, because on the page they have no name either (plan §6.3).
 */
export function describePictures(series: Pick<FeaturedSeries, 'label' | 'kind' | 'stage_order'>[]): string {
  const counts = new Map<string, number>();
  for (const picture of series) {
    if (picture.stage_order !== 0) continue;
    const kind = describeKind(picture);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const parts = [...counts].map(([kind, count]) => {
    if (count === 1) return `${/^([aeiou]|X-ray|MRI)/.test(kind) ? 'an' : 'a'} ${kind}`;
    return `${NUMBERS[count] ?? count} ${kind.endsWith('series') ? kind : `${kind}s`}`;
  });
  return new Intl.ListFormat('en').format(parts);
}
