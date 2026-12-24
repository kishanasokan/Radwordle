import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadPuzzles, selectCases } from '@/scripts/featured/loadPuzzles';
import { formatReport } from '@/scripts/featured/report';
import { numbered, validFiles, writeFiles, type PuzzleFiles } from '../fixtures/featured/puzzleFiles';

const created: string[] = [];

function write(edit: (files: PuzzleFiles) => void = () => {}): string {
  const files = validFiles();
  edit(files);
  const dataDir = writeFiles(files);
  created.push(dataDir);
  return dataDir;
}

const load = (edit?: (files: PuzzleFiles) => void) => loadPuzzles(write(edit));

/** The problems of week 1 as "level field: message", without the note about its empty stage. */
function problemsAfter(edit: (files: PuzzleFiles) => void): string[] {
  return load(edit)
    .cases[0].problems.filter((problem) => problem.level !== 'note')
    .map(({ level, field, message }) => `${level} ${field ?? ''}: ${message}`);
}

afterEach(() => {
  for (const dataDir of created.splice(0)) fs.rmSync(dataDir, { recursive: true });
});

describe('a valid folder', () => {
  it('is ready, with only a note about the empty stage', () => {
    const { cases, warnings } = load();
    expect(cases.map((item) => [item.name, item.ready])).toEqual([['W01 c901', true], ['W02 c902', true]]);
    expect(cases[0].problems).toEqual([{ level: 'note', message: 'Nothing new appears on stage 5. That is allowed.' }]);
    expect(warnings).toEqual([]);
  });

  it('puts the case and its catalog row into the database form', () => {
    expect(load().cases[0].content?.case).toEqual({
      catalog_n: 901,
      answer: 'Invented diagnosis beta',
      vignette_broad: 'A broad invented clue.',
      vignette_narrow: 'A narrow invented clue.',
      clue_vignette: 'narrow',
      clue_origin: 'full_case',
      radiopaedia_rid: 900001,
      radiopaedia_url: 'https://example.com/cases/900001',
      radiopaedia_title: 'Invented case one',
      case_author: 'Invented Author',
      co_author_credit: null,
      doi: 'https://example.com/doi/900001',
      study_ids: [7001, 7002],
      published_on: '2025-12-07',
      citation: 'Case courtesy of Invented Author, example.com, ID 900001',
      citation_full: 'Invented Author, "Invented case", example.com, 901',
      category: 'GI',
      domain: 'Neoplastic',
    });
  });

  it('puts each caption and source on its own picture, also when two labels are the same', () => {
    const series = load().cases[0].content!.series;
    expect(series.map((item) => [item.picture_no, item.label, item.stage_order, item.study_id])).toEqual([
      [1, 'CT Axial', 0, 7001],
      [2, 'CT Axial', 1, 7001],
      [3, 'Pathology slide', 3, null],
    ]);
    expect(series[0]).toMatchObject({ caption: 'Invented study description', caption_stage_order: 4, caption_origin: 'full_case', source_url: null });
    expect(series[1]).toMatchObject({ caption: null, caption_stage_order: null, caption_origin: null, source_url: null });
    expect(series[2]).toMatchObject({
      caption: null,
      source_title: 'Invented article',
      source_author: 'Invented Pathologist',
      source_url: 'https://example.com/slide',
      source_license: 'CC BY 4.0',
      source_license_url: 'https://creativecommons.org/licenses/by/4.0/',
      source_credit: 'Invented slide by Invented Pathologist, CC BY 4.0',
      source_rid: null,
    });
  });

  it('keeps all ten hints, with null for the unused ones', () => {
    const hints = load().cases[0].content!.hints;
    expect(hints.map((hint) => hint.stage_order)).toEqual([1, null, 2, null, null, null, null, null, null, null]);
    expect(hints[0]).toEqual({ option_no: 1, text: 'Invented hint 1', tag: 'IMG', modality: 'CT', origin: 'generated', stage_order: 1 });
    expect(hints[1].modality).toBeNull();
  });

  it('splits lab ranges into numbers and words', () => {
    const [panel] = load().cases[0].content!.labs;
    expect(panel).toMatchObject({ name: 'Chemistry', stage_order: 3, display_order: 0 });
    expect(panel.values).toEqual([
      { test: 'Invented level', value: 14.5, value_text: null, unit: 'mg/dL', ref_low: 0.5, ref_high: 12, ref_text: null, origin: 'mixed', display_order: 0 },
      { test: 'Invented ratio', value: 14, value_text: null, unit: null, ref_low: null, ref_high: null, ref_text: '< 10', origin: 'generated', display_order: 1 },
      { test: 'Invented culture', value: null, value_text: 'Pending', unit: null, ref_low: null, ref_high: null, ref_text: 'No growth', origin: 'full_case', display_order: 2 },
    ]);
  });

  it('puts images in natural order and leaves out skipped slices and other files', () => {
    const [picture] = load((files) => {
      files.folders['W01-c901/01 CT Axial'].push('source.json', '.DS_Store', '._1.jpg');
    }).cases[0].pictures;
    expect(picture.images).toEqual(numbered(12));
    expect(picture.keptImages).toEqual(numbered(11).slice(2));
  });
});

describe('finding folders', () => {
  it('matches on the case number and picture number only', () => {
    expect(
      problemsAfter((files) => {
        files.folders = {
          'W44-c901 moved/1 Any other label': numbered(12),
          'W44-c901 moved/02 typo': numbered(3),
          'W44-c901 moved/03': ['slide.jpg'],
        };
      }),
    ).toEqual([]);
  });

  it('reports two folders for one case', () => {
    expect(problemsAfter((files) => void (files.folders['W09-c901/01 CT'] = numbered(12)))).toEqual([
      'error case folder: more than one matches: W01-c901, W09-c901. Keep one.',
    ]);
  });

  it('reports two folders for one picture', () => {
    expect(problemsAfter((files) => void (files.folders['W01-c901/2 copy'] = numbered(3)))).toEqual([
      'error picture 2: more than one folder starts with 2: 2 copy, 02 CT Axial. Keep one.',
    ]);
  });

  it('warns about folders that match nothing', () => {
    const { cases, warnings } = load((files) => {
      files.folders['W01-c901/3D model'] = [];
      files.folders['W05-c999/01 CT'] = [];
    });
    expect(cases[0].ready).toBe(true);
    expect(cases[0].problems).toContainEqual({ level: 'warning', message: 'The folder "3D model" matches no picture and won\'t be used. Correct its number or remove it.' });
    expect(warnings).toEqual(["The folder cases/W05-c999 matches no puzzle and won't be used."]);
  });

  it('lists missing images without calling them mistakes', () => {
    const { cases } = load((files) => {
      delete files.folders['W01-c901/02 CT Axial'];
      files.folders['W01-c901/03 Pathology slide'] = ['source.json'];
      delete files.folders['W02-c902/01 XR'];
    });
    expect(cases.map((item) => item.ready)).toEqual([false, false]);
    expect(cases[0].content).not.toBeNull();
    const report = formatReport(cases);
    expect(report).toContain('missing  picture 2: the folder "02 CT Axial" isn\'t there.');
    expect(report).toContain('missing  picture 3: no images in "03 Pathology slide".');
    expect(report).toContain("missing  The folder cases/W02-c902 isn't there. All 1 pictures are missing.");
    expect(report).toContain('2 puzzles: 0 ready, 2 with images missing, 0 with mistakes.');
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any -- these edits break the records on purpose */
describe('each mistake gives one clear message', () => {
  const inPuzzle = (edit: (puzzle: any) => void) => (files: PuzzleFiles) => edit(files.puzzles[0]);
  const inSource = (edit: (source: any) => void) => (files: PuzzleFiles) => edit(files.sources[0]);
  const inCatalog = (edit: (row: Record<string, string>) => void) => (files: PuzzleFiles) => edit(files.catalog[0]);

  const mistakes: [name: string, edit: (files: PuzzleFiles) => void, message: string][] = [
    // Answer and clue
    ['no answer', inPuzzle((p) => delete p.answer), 'error answer: is missing. Correct it in puzzles.json.'],
    ['an empty answer', inPuzzle((p) => (p.answer = ' ')), 'error answer: is empty. Correct it in puzzles.json.'],
    ['an answer that differs from the guess list', inPuzzle((p) => (p.conditions_name = 'Another name')), 'error conditions_name: is "Another name" but the answer is "Invented diagnosis beta".'],
    ['an unknown clue', inPuzzle((p) => (p.clue.which = 'short')), 'error clue, which: must be broad or narrow.'],
    ['clue text that differs from its vignette', inPuzzle((p) => (p.clue.text = 'Old wording')), 'error clue.text: differs from vignettes.narrow.'],

    // Pictures and stages
    ['no picture on stage 0', inPuzzle((p) => (p.series[0].stage = 1)), 'error series: has no picture on stage 0.'],
    ['a gap in the picture numbers', (f) => { f.puzzles[0].series[1].picture_no = 4; f.folders = { 'c901/01': numbered(12), 'c901/03': ['a.png'], 'c901/04': numbered(3) }; }, 'error series: pictures are numbered 1, 3, 4.'],
    ['a stage past 5', inPuzzle((p) => (p.series[1].stage = 6)), 'error picture 2, stage: must be a whole number from 0 to 5.'],
    ['an unknown kind', inPuzzle((p) => (p.series[1].kind = 'video')), 'error picture 2, kind: must be stack, single, pathology or gross.'],
    ['a start slice past the end', inPuzzle((p) => (p.series[1].start_slice = 4)), 'error picture 2, start_slice: is 4, but there are only 3 images.'],
    ['a caption before its picture', inPuzzle((p) => (p.captions[0] = { ...p.captions[0], picture_no: 2, stage: 0 })), 'error caption of picture 2, stage: is 0, but the picture appears on stage 1.'],
    ['two captions on one picture', inPuzzle((p) => p.captions.push(p.captions[0])), 'error captions: picture 1 has more than one.'],
    ['a caption without a picture', inPuzzle((p) => (p.captions[0].picture_no = 8)), 'error captions: there is no picture 8.'],

    // Hints
    ['a hint on stage 0', inPuzzle((p) => (p.hint_options[1].stage = 0)), 'error hint option 2, stage: must be a whole number from 1 to 5.'],
    ['two hints on one stage', inPuzzle((p) => { p.hint_options[2].stage = 1; p.hints[1].stage = 1; }), 'error hint_options: stage 1 has more than one hint.'],
    ['nine hint options', inPuzzle((p) => p.hint_options.pop()), 'error hint_options: holds options 1, 2, 3, 4, 5, 6, 7, 8, 9.'],
    ['hints that disagree with the options', inPuzzle((p) => (p.hints[0].text = 'Old wording')), "error hints: doesn't agree with hint_options (option 1)."],
    ['a used hint missing from hints', inPuzzle((p) => p.hints.pop()), "error hints: doesn't agree with hint_options (option 3)."],

    // Labs
    ['a lab on stage 6', inPuzzle((p) => (p.labs[0].stage = 6)), 'error lab panel "Chemistry", stage: must be a whole number from 0 to 5.'],
    ['a lab without a result', inPuzzle((p) => (p.labs[0].values[2].value_text = '')), 'error lab "Invented culture" in "Chemistry": has no result.'],
    ['a lab value typed as text', inPuzzle((p) => (p.labs[0].values[0].value = '14.5')), 'error lab panel "Chemistry", result "Invented level", value: must be a number or null.'],
    ['two ranges in words', inPuzzle((p) => (p.labs[0].values[1].ref_text = 'Low')), 'error lab "Invented ratio" in "Chemistry": has more than one normal range in words (< 10 and Low).'],
    ['a backwards range', inPuzzle((p) => (p.labs[0].values[0].ref_low = '20')), 'error lab "Invented level" in "Chemistry": has a normal range that runs backwards, 20 to 12.'],
    ['two panels with one name', inPuzzle((p) => p.labs.push(p.labs[0])), 'error labs: has two panels called "Chemistry".'],

    // Skipped slices
    ['a skipped range past the last image', inPuzzle((p) => (p.series[0].skip_slices = [[10, 14]])), 'error picture 1, skip_slices: [10, 14] goes past the last image, 12.'],
    ['a skipped range that starts at 0', inPuzzle((p) => (p.series[0].skip_slices = [[0, 2]])), 'error picture 1, skip_slices range 1: must be a whole number, 1 or more.'],
    ['overlapping ranges', inPuzzle((p) => (p.series[0].skip_slices = [[1, 3], [3, 4]])), 'error picture 1, skip_slices: [3, 4] overlaps the range before it or is out of order.'],
    ['ranges out of order', inPuzzle((p) => (p.series[0].skip_slices = [[12, 12], [1, 2]])), 'error picture 1, skip_slices: [1, 2] overlaps the range before it or is out of order.'],
    ['a backwards skipped range', inPuzzle((p) => (p.series[0].skip_slices = [[4, 2]])), 'error picture 1, skip_slices: [4, 2] runs backwards.'],
    ['a wrong slices_kept', inPuzzle((p) => (p.series[0].slices_kept = 10)), 'error picture 1, slices_kept: is 10, but 12 images minus the skipped ones is 9.'],
    ['a stack that keeps one image', inPuzzle((p) => Object.assign(p.series[0], { skip_slices: [[2, 12]], slices_kept: 1 })), 'error picture 1, skip_slices: leaves 1 of 12 images'],
    ['a misspelled skip_slices', inPuzzle((p) => { p.series[0].skip_slice = p.series[0].skip_slices; delete p.series[0].skip_slices; }), 'error picture 1, skip_slices: must be a list, [] when nothing is skipped.'],

    // Image folders
    ['an image too few', (f) => (f.folders['W01-c901/02 CT Axial'] = numbered(2)), 'warning picture 2: "02 CT Axial" holds 2 images, but slices is 3.'],
    ['an image too few in a series with skipped slices', (f) => (f.folders['W01-c901/01 CT Axial'] = numbered(11)), 'error picture 1: "01 CT Axial" holds 11 images, but slices is 12. skip_slices would remove the wrong images.'],
    ['a stack with one image', (f) => (f.folders['W01-c901/02 CT Axial'] = numbered(1)), 'error picture 2: is a stack, but "02 CT Axial" holds 1 image.'],
    ['two pathology images', (f) => (f.folders['W01-c901/03 Pathology slide'] = numbered(2)), 'error picture 3: is a pathology picture, but "03 Pathology slide" holds 2 images.'],

    // Sources of outside images
    ['no source', (f) => (f.sources = []), 'error picture 3, source: has no entry in pathology_sources.json.'],
    ['no source page', inSource((s) => delete s.source_page_url), 'error picture 3, source, source_page_url: must be a full web address, such as https://…. Correct it in pathology_sources.json.'],
    ['no license', inSource((s) => (s.license = '')), 'error picture 3, source, license: is empty.'],
    ['no credit', inSource((s) => delete s.credit), 'error picture 3, source, credit: is missing.'],
    ['a license without changes', inSource((s) => (s.license = 'CC BY-ND 4.0')), 'error picture 3, license: CC BY-ND 4.0 forbids changed copies'],
    ['a non-commercial license', inSource((s) => (s.license = 'CC BY-NC-SA 4.0')), 'error picture 3, license: CC BY-NC-SA 4.0 forbids commercial use.'],

    // Catalog
    ['no catalog row', (f) => f.catalog.shift(), 'error catalog_n: radiopaedia_featured_catalog.csv has no row with n = 901.'],
    ['a catalog row of another case', inCatalog((row) => (row.rid = '123')), 'error rid: is 900001, but row 901 of radiopaedia_featured_catalog.csv has 123.'],
    ['a date that does not exist', inCatalog((row) => (row.published = '31 Feb 2025')), 'error catalog, published: must be a date such as 7 Dec 2025.'],
    ['study ids with letters', inCatalog((row) => (row.study_ids = '7001; x')), 'error catalog, study_ids: must be numbers separated by ;.'],
    ['a co-author credit without names', inCatalog((row) => (row.co_author_credit = 'Case co-authors:')), 'warning co_author_credit: is "Case co-authors:" with no names after it.'],

    // Across puzzles
    ['two puzzles in one week', (f) => (f.puzzles[1].week = 1), 'error week: is used by more than one puzzle: W01 c901, W01 c902.'],
  ];

  it.each(mistakes)('%s', (_, edit, message) => {
    const problems = problemsAfter(edit);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(message);
  });

  it('names a puzzle by its place when its week is wrong, and still checks the others', () => {
    const { cases } = load(inPuzzle((p) => (p.week = 'one')));
    expect(cases.map((item) => [item.name, item.ready])).toEqual([['Puzzle 1 in the file', false], ['W02 c902', true]]);
  });
});

describe('sources and licenses that are fine', () => {
  const sourceAfter = (edit: (source: any) => void) => (files: PuzzleFiles) => edit(files.sources[0]);

  it("accepts Radiopaedia's own non-commercial license", () => {
    expect(problemsAfter(sourceAfter((s) => Object.assign(s, { license: 'CC BY-NC-SA 3.0', source_page_url: 'https://radiopaedia.org/cases/1' })))).toEqual([]);
  });

  it('accepts a license Kishan confirmed', () => {
    expect(problemsAfter(sourceAfter((s) => Object.assign(s, { license: 'CC BY-NC-ND 4.0', license_confirmed: true })))).toEqual([]);
  });

  it('matches by label when an entry has no picture number', () => {
    const { cases } = load(sourceAfter((s) => delete s.picture_no));
    expect(cases[0].content?.series[2].source_url).toBe('https://example.com/slide');
  });
});

describe('choosing cases', () => {
  it('takes a week, a case or all', () => {
    const { cases } = load();
    const names = (which: string) => selectCases(cases, which).map((item) => item.name);
    expect(names('W02')).toEqual(['W02 c902']);
    expect(names('w2')).toEqual(['W02 c902']);
    expect(names('c901')).toEqual(['W01 c901']);
    expect(names('all')).toEqual(['W01 c901', 'W02 c902']);
    expect(() => names('W50')).toThrow('puzzles.json has no puzzle W50.');
    expect(() => names('2')).toThrow('"2" isn\'t a week (W01), a case (c037) or all.');
  });
});

describe('unreadable files', () => {
  it('says which file is missing or broken', () => {
    const dataDir = write();
    fs.writeFileSync(path.join(dataDir, 'puzzles.json'), '[{]');
    expect(() => loadPuzzles(dataDir)).toThrow("puzzles.json isn't valid JSON");
    fs.rmSync(path.join(dataDir, 'puzzles.json'));
    expect(() => loadPuzzles(dataDir)).toThrow(`puzzles.json isn't in ${dataDir}`);
  });
});

describe('pnpm featured:check', () => {
  const run = (dataDir: string, ...args: string[]) =>
    spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/featured/check.ts', ...args], {
      encoding: 'utf8',
      env: { ...process.env, FEATURED_DATA_DIR: dataDir },
    });

  it('prints the report and exits with 0 only when every chosen case is ready', () => {
    const dataDir = write((files) => delete files.folders['W02-c902/01 XR']);
    const ready = run(dataDir, 'W01');
    expect(ready.stdout).toContain('W01 c901  ready');
    expect(ready.stdout).toContain('3 pictures. 1 series with skipped slices, 3 images in total.');
    expect(ready.status).toBe(0);

    const all = run(dataDir, 'all');
    expect(all.stdout).toContain('W02 c902  images missing');
    expect(all.status).toBe(1);
  }, 30_000);

  it('explains a missing argument and a missing folder', () => {
    expect(run(write()).stderr).toContain('Say what to check');
    const noFolder = run('/nowhere/at/all', 'all');
    expect(noFolder.stderr).toContain("The folder /nowhere/at/all isn't there.");
    expect(noFolder.status).toBe(1);
  }, 30_000);
});
