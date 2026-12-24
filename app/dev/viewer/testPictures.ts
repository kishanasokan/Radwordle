import type { FeaturedSeries } from '@/types/featured';

/** Invented pictures for /dev/viewer. The real ones can't be in this public repo (plan §2.2). */
function picture(name: string, picture_no: number, rest: Pick<FeaturedSeries, 'label' | 'kind' | 'slice_count' | 'width' | 'height'>): FeaturedSeries {
  return {
    id: name,
    picture_no,
    stage_order: 0,
    storage_prefix: name,
    start_slice: null,
    caption: null,
    caption_stage_order: null,
    source_url: null,
    source_credit: null,
    source_license: null,
    source_license_url: null,
    ...rest,
  };
}

export const TEST_PICTURES = [
  picture('ct', 1, { label: 'CT chest, test drawing', kind: 'stack', slice_count: 120, width: 768, height: 640 }),
  picture('mri', 2, { label: 'MRI brain, test drawing', kind: 'stack', slice_count: 24, width: 640, height: 768 }),
  picture('xr', 3, { label: 'X-ray, test drawing', kind: 'single', slice_count: 1, width: 1600, height: 1400 }),
];
