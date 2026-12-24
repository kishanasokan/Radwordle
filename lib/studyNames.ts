import type { FeaturedSeries } from '@/types/featured';

/** Names of studies that are clear in one short word. The first word of most labels is one. */
const STUDIES: Record<string, string> = { Fluoroscopy: 'Fluoro' };
const OTHER_PICTURES = { pathology: 'Slide', gross: 'Specimen', single: 'Photo', stack: 'Images' };

/** What radiologists write for a study. */
const ABBREVIATIONS: Record<string, string> = { 'X-ray': 'XR', MRI: 'MR', Ultrasound: 'US', Nuclear: 'NM', Mammography: 'Mammo' };

/** "CT Axial C+ arterial phase" is "CT", and "MRI Axial T2" is "MRI". */
export function studyName({ label, kind }: Pick<FeaturedSeries, 'label' | 'kind'>): string {
  if (kind === 'pathology' || kind === 'gross') return OTHER_PICTURES[kind];
  const study = label.match(/^(X-ray|XR|CT|MRI|MRA|Ultrasound|Fluoroscopy|DSA|PET|SPECT|Nuclear|ERCP|Mammography)\b(-CT|\/CT)?/)?.[0];
  return study ? (STUDIES[study] ?? study) : OTHER_PICTURES[kind];
}

/** The same with "XR", "MR", "US" and "NM", for the steps above the picture on phones and the squares of the results card. */
export function shortStudyName(series: Pick<FeaturedSeries, 'label' | 'kind'>): string {
  const name = studyName(series);
  return ABBREVIATIONS[name] ?? name;
}
