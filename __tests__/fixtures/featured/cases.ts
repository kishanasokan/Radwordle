import { weekStart } from '@/lib/gameLogic';
import type { FeaturedCase, FeaturedCaseStats, FeaturedLabValue, FeaturedSeries } from '@/types/featured';

/**
 * Invented Featured Cases, used by the site when FEATURED_FIXTURES=1 (see lib/featured.ts).
 * No real puzzle, patient, author or Radiopaedia case. The image folders don't exist.
 *
 * - Case 1 has one single image, a clue and no hints.
 * - Case 2 has every picture open from the start.
 * - Case 3 is this week's case. Its stages are: a stack, hint only, picture + hint, labs + picture,
 *   caption only, and one empty stage.
 * - Case 4 comes out next Sunday, so nothing may show it yet.
 */

function series(caseNo: number, pictureNo: number, label: string, rest: Partial<FeaturedSeries> = {}): FeaturedSeries {
  const slug = label.toLowerCase().replaceAll(' ', '-');
  return {
    id: `case-${caseNo}-picture-${pictureNo}`,
    picture_no: pictureNo,
    label,
    kind: 'stack',
    stage_order: 0,
    storage_prefix: `featured/c90${caseNo}-sample/0${pictureNo}-${slug}/v1`,
    slice_count: rest.kind && rest.kind !== 'stack' ? 1 : 24,
    start_slice: null,
    width: 768,
    height: 768,
    caption: null,
    caption_stage_order: null,
    source_url: null,
    source_credit: null,
    source_license: null,
    source_license_url: null,
    ...rest,
  };
}

function labValue(test: string, rest: Partial<FeaturedLabValue>): FeaturedLabValue {
  return {
    id: `lab-${test}`,
    test,
    value: null,
    value_text: null,
    unit: null,
    ref_low: null,
    ref_high: null,
    ref_text: null,
    flag: null,
    ...rest,
  };
}

function featuredCase(caseNo: number, releaseDay: number, rest: Partial<FeaturedCase>): FeaturedCase {
  return {
    id: `case-${caseNo}`,
    case_number: caseNo,
    release_day: releaseDay,
    answer: 'Invented diagnosis alpha',
    condition_description: 'An invented condition for trying out the page.',
    clue: 'An invented patient has invented symptoms.',
    radiopaedia_rid: 900000 + caseNo,
    radiopaedia_url: `https://example.com/cases/${900000 + caseNo}`,
    case_author: 'Invented Author',
    co_author_credit: null,
    citation: `Case courtesy of Invented Author, example.com, ID ${900000 + caseNo}`,
    citation_full: `Invented Author. Invented case ${caseNo}. example.com. ID ${900000 + caseNo}`,
    preview_path: null,
    series: [],
    hints: [],
    lab_panels: [],
    ...rest,
  };
}

const ALPHA = 'Invented diagnosis alpha';
// The trailing space is deliberate: some real names have one.
const BETA = 'Invented diagnosis beta ';

function allCases(today: number): FeaturedCase[] {
  const thisWeek = weekStart(today);
  return [
    featuredCase(4, thisWeek + 7, { answer: BETA, series: [series(4, 1, 'Next week')] }),
    featuredCase(3, thisWeek, {
      answer: ALPHA,
      preview_path: 'featured/c903-sample/preview-v1.webp',
      series: [
        series(3, 1, 'CT Axial', { slice_count: 120, start_slice: 40, caption: 'Invented study description', caption_stage_order: 4 }),
        series(3, 2, 'XR', { kind: 'single', stage_order: 2, width: 1600, height: 1200 }),
        series(3, 3, 'Pathology slide', {
          kind: 'pathology',
          stage_order: 3,
          width: 1600,
          height: 1200,
          source_url: 'https://example.com/slide',
          source_credit: 'Invented slide by Invented Pathologist, CC BY-SA 4.0',
          source_license: 'CC BY-SA 4.0',
          source_license_url: 'https://creativecommons.org/licenses/by-sa/4.0/',
        }),
      ],
      hints: [
        { id: 'case-3-hint-1', stage_order: 1, text: 'Invented hint for stage 1' },
        { id: 'case-3-hint-2', stage_order: 2, text: 'Invented hint for stage 2' },
      ],
      lab_panels: [
        {
          id: 'case-3-labs-1',
          name: 'CBC',
          stage_order: 3,
          values: [
            labValue('WBC', { value: 15.2, unit: '×10⁹/L', ref_low: 4, ref_high: 11, flag: 'H' }),
            labValue('Hemoglobin', { value: 9.8, unit: 'g/dL', ref_low: 12, ref_high: 16, flag: 'L' }),
            labValue('Platelets', { value: 250, unit: '×10⁹/L', ref_low: 150, ref_high: 400 }),
            labValue('Culture', { value_text: 'Pending' }),
          ],
        },
      ],
    }),
    featuredCase(2, thisWeek - 7, {
      answer: BETA,
      series: [series(2, 1, 'MRI T1'), series(2, 2, 'MRI T2'), series(2, 3, 'MRI DWI')],
      hints: [{ id: 'case-2-hint-1', stage_order: 1, text: 'Invented hint for stage 1' }],
    }),
    featuredCase(1, thisWeek - 14, {
      answer: ALPHA,
      series: [series(1, 1, 'XR', { kind: 'single', width: 1200, height: 1600 })],
    }),
  ];
}

/** The cases a player may see on this day, newest first. */
export function releasedCases(today: number): FeaturedCase[] {
  return allCases(today).filter((c) => c.release_day <= today);
}

export const CASE_STATS: FeaturedCaseStats = {
  timesPlayed: 100,
  wins: 80,
  guessDistribution: { 1: 5, 2: 15, 3: 25, 4: 20, 5: 10, 6: 5 },
};
