import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** An invented local puzzle folder (plan §4.3). No real puzzle, patient, author or image is used. */

/* eslint-disable @typescript-eslint/no-explicit-any -- the tests break these records on purpose */
export interface PuzzleFiles {
  puzzles: any[];
  sources: any[];
  catalog: Record<string, string>[];
  /** Folder below `cases/` and the files in it. */
  folders: Record<string, string[]>;
}

export const numbered = (count: number) => Array.from({ length: count }, (_, i) => `${i + 1}.jpg`);

function picture(pictureNo: number, rest: object) {
  return {
    picture_no: pictureNo,
    folder: 'ignored',
    label: 'CT Axial',
    kind: 'stack',
    stage: 0,
    needs_source: false,
    study_id: '7001',
    slices: 12,
    start_slice: null,
    skip_slices: [],
    slices_kept: 12,
    ...rest,
  };
}

/**
 * Two invented cases that pass every check.
 * - Week 1 has two pictures with the same label, a skipped range, an outside pathology slide, a caption on
 *   a later stage, two hints, labs, and nothing on stage 5.
 * - Week 2 has one single image.
 */
export function validFiles(): PuzzleFiles {
  const hintOptions = Array.from({ length: 10 }, (_, i) => ({
    option_no: i + 1,
    tag: i === 0 ? 'IMG' : 'HX',
    modality: i === 0 ? 'CT' : '',
    origin: 'generated',
    stage: [1, null, 2][i] ?? null,
    text: `Invented hint ${i + 1}`,
  }));
  const usedHints = hintOptions.filter((hint) => hint.stage !== null);

  const puzzle = {
    week: 1,
    catalog_n: 901,
    title: 'Invented case one',
    rid: '900001',
    case_url: 'https://example.com/cases/900001',
    doi: 'https://example.com/doi/900001',
    case_author: 'Invented Author',
    citation: 'Case courtesy of Invented Author, example.com, ID 900001',
    answer: 'Invented diagnosis beta',
    conditions_name: 'Invented diagnosis beta ',
    clue: { which: 'narrow', text: 'A narrow invented clue.', origin: 'case' },
    vignettes: { broad: 'A broad invented clue.', narrow: 'A narrow invented clue.' },
    series: [
      picture(1, { skip_slices: [[1, 2], [12, 12]], slices_kept: 9 }),
      picture(2, { stage: 1, slices: 3, slices_kept: 3 }),
      picture(3, { label: 'Pathology slide', kind: 'pathology', stage: 3, needs_source: true, study_id: null, slices: 1, slices_kept: 1 }),
    ],
    captions: [{ picture_no: 1, stage: 4, text: 'Invented study description', origin: 'case' }],
    hint_options: hintOptions,
    hints: usedHints.map((hint) => ({ ...hint })),
    labs: [
      {
        panel: 'Chemistry',
        stage: 3,
        values: [
          { test: 'Invented level', value: 14.5, value_text: '', unit: 'mg/dL', ref_low: '0.5', ref_high: '12', ref_text: '', origin: 'mixed' },
          { test: 'Invented ratio', value: 14, value_text: '', unit: '', ref_low: '', ref_high: '< 10', ref_text: '', origin: 'generated' },
          { test: 'Invented culture', value: null, value_text: 'Pending', unit: '', ref_low: '', ref_high: '', ref_text: 'No growth', origin: 'case' },
        ],
      },
    ],
    difficulty: 'ignored',
    changes: [],
  };

  return {
    puzzles: [
      puzzle,
      {
        ...structuredClone(puzzle),
        week: 2,
        catalog_n: 902,
        title: 'Invented case two',
        rid: '900002',
        answer: 'Invented diagnosis gamma',
        conditions_name: null,
        series: [picture(1, { label: 'XR', kind: 'single', slices: 1, slices_kept: 1 })],
        captions: [],
        labs: [],
      },
    ],
    sources: [
      {
        catalog_n: 901,
        picture_no: 3,
        label: 'Pathology slide',
        title: 'Invented article',
        author: 'Invented Pathologist',
        source_page_url: 'https://example.com/slide',
        license: 'CC BY 4.0',
        license_url: 'https://creativecommons.org/licenses/by/4.0/',
        credit: 'Invented slide by Invented Pathologist, CC BY 4.0',
        rid: null,
      },
    ],
    catalog: [901, 902].map((n) => ({
      n: String(n),
      rid: String(900000 + n - 900),
      study_ids: '7001; 7002',
      published: '7 Dec 2025',
      citation_full: `Invented Author, "Invented case", example.com, ${n}`,
      category: 'GI',
      domain: 'Neoplastic',
      co_author_credit: '',
    })),
    folders: {
      'W01-c901/01 CT Axial': numbered(12),
      'W01-c901/02 CT Axial': numbered(3),
      'W01-c901/03 Pathology slide': ['slide.PNG'],
      'W02-c902/01 XR': ['image.webp'],
    },
  };
}

/** Writes the folder to a temporary place and returns its path. */
export function writeFiles({ puzzles, sources, catalog, folders }: PuzzleFiles): string {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'featured-'));
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const columns = Object.keys(catalog[0]);
  const csv = [columns, ...catalog.map((row) => columns.map((column) => row[column]))].map((row) => row.map(quote).join(',')).join('\n');

  fs.writeFileSync(path.join(dataDir, 'puzzles.json'), JSON.stringify(puzzles));
  fs.writeFileSync(path.join(dataDir, 'pathology_sources.json'), JSON.stringify(sources));
  // Excel puts this mark at the start when it saves the file.
  fs.writeFileSync(path.join(dataDir, 'radiopaedia_featured_catalog.csv'), `\uFEFF${csv}`);
  for (const [folder, files] of Object.entries(folders)) {
    const dir = path.join(dataDir, 'cases', folder);
    fs.mkdirSync(dir, { recursive: true });
    for (const file of files) fs.writeFileSync(path.join(dir, file), '');
  }
  return dataDir;
}
