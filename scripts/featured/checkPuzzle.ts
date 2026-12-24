import type { ImageSource, Puzzle } from './puzzleSchema';

/**
 * - error: the case can't be uploaded until it is fixed.
 * - missing: images aren't in the folder yet, so the case can't be uploaded either.
 * - warning: probably a mistake, but the case can go ahead.
 * - note: worth knowing, nothing to do.
 */
export interface Problem {
  level: 'error' | 'missing' | 'warning' | 'note';
  /** The field, in words. Left out when the message is about the whole case. */
  field?: string;
  /** What is wrong and what to do. */
  message: string;
}

const error = (field: string, message: string): Problem => ({ level: 'error', field, message });

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const isNumber = (value: string | null) => value !== null && /^-?\d+(\.\d+)?$/.test(value);

const repeated = <T>(values: T[]) => [...new Set(values.filter((value, i) => values.indexOf(value) !== i))];

/** Stages 1 to 5 on which nothing new appears. */
export function emptyStages(puzzle: Puzzle): number[] {
  const filled = new Set(
    [...puzzle.series, ...puzzle.captions, ...puzzle.labs, ...puzzle.hint_options].map((item) => item.stage),
  );
  return [1, 2, 3, 4, 5].filter((stage) => !filled.has(stage));
}

/** Whether an image, counted from 1 in its folder, is left out. */
export const isSkipped = (picture: Puzzle['series'][number], image: number) =>
  picture.skip_slices.some(([from, to]) => image >= from && image <= to);

function checkAnswerAndClue(puzzle: Puzzle): Problem[] {
  const problems: Problem[] = [];
  const { answer, conditions_name, clue, vignettes } = puzzle;
  if (conditions_name !== null && !sameName(answer, conditions_name)) {
    problems.push(error('conditions_name', `is "${conditions_name}" but the answer is "${answer}". Make them the same name, or set conditions_name to null if the answer isn't in the guess list yet.`));
  }
  if (clue.text !== vignettes[clue.which]) {
    problems.push(error('clue.text', `differs from vignettes.${clue.which}. Copy the correct wording into both.`));
  }
  return problems;
}

function checkSkippedSlices(picture: Puzzle['series'][number]): Problem[] {
  const field = `picture ${picture.picture_no}, skip_slices`;
  let previousEnd = 0;
  for (const [from, to] of picture.skip_slices) {
    const name = `[${from}, ${to}]`;
    if (from > to) return [error(field, `${name} runs backwards. Put the lower number first.`)];
    if (to > picture.slices) {
      return [error(field, `${name} goes past the last image, ${picture.slices}. Correct the range, or slices if that is wrong.`)];
    }
    if (from <= previousEnd) {
      return [error(field, `${name} overlaps the range before it or is out of order. List the ranges from low to high without overlap.`)];
    }
    previousEnd = to;
  }

  const kept = picture.slices - picture.skip_slices.reduce((total, [from, to]) => total + to - from + 1, 0);
  if (kept !== picture.slices_kept) {
    return [error(`picture ${picture.picture_no}, slices_kept`, `is ${picture.slices_kept}, but ${picture.slices} images minus the skipped ones is ${kept}. Correct skip_slices or slices_kept.`)];
  }
  const needed = picture.kind === 'stack' ? 2 : 1;
  if (kept < needed) {
    return [error(field, `leaves ${kept} of ${picture.slices} images, and a ${picture.kind} picture needs at least ${needed}. Skip fewer images or change kind.`)];
  }
  return [];
}

function checkPictures(puzzle: Puzzle): Problem[] {
  const problems: Problem[] = [];
  const { series, captions } = puzzle;

  const numbers = series.map((picture) => picture.picture_no).sort((a, b) => a - b);
  if (numbers.some((number, i) => number !== i + 1)) {
    problems.push(error('series', `pictures are numbered ${numbers.join(', ')}. Number them 1, 2, 3… with no gaps or repeats.`));
  }
  if (!series.some((picture) => picture.stage === 0)) {
    problems.push(error('series', 'has no picture on stage 0. Put at least one picture on stage 0.'));
  }

  for (const picture of series) {
    problems.push(...checkSkippedSlices(picture));
    if (picture.start_slice !== null && picture.start_slice > picture.slices) {
      problems.push(error(`picture ${picture.picture_no}, start_slice`, `is ${picture.start_slice}, but there are only ${picture.slices} images. Use a number from 1 to ${picture.slices}, or null for the middle.`));
    }
  }

  for (const number of repeated(captions.map((caption) => caption.picture_no))) {
    problems.push(error('captions', `picture ${number} has more than one. Keep one caption per picture.`));
  }
  for (const caption of captions) {
    const picture = series.find((item) => item.picture_no === caption.picture_no);
    if (!picture) {
      problems.push(error('captions', `there is no picture ${caption.picture_no}. Correct the caption's picture_no.`));
    } else if (caption.stage < picture.stage) {
      problems.push(error(`caption of picture ${caption.picture_no}, stage`, `is ${caption.stage}, but the picture appears on stage ${picture.stage}. Move the caption to stage ${picture.stage} or later.`));
    }
  }
  return problems;
}

function checkHints(puzzle: Puzzle): Problem[] {
  const problems: Problem[] = [];
  const { hint_options: options, hints } = puzzle;

  const numbers = options.map((hint) => hint.option_no).sort((a, b) => a - b);
  if (numbers.length !== 10 || numbers.some((number, i) => number !== i + 1)) {
    problems.push(error('hint_options', `holds options ${numbers.join(', ') || 'none'}. It needs options 1 to 10, once each.`));
  }

  const used = options.filter((hint) => hint.stage !== null);
  for (const stage of repeated(used.map((hint) => hint.stage))) {
    problems.push(error('hint_options', `stage ${stage} has more than one hint. Keep one and set the others to null.`));
  }

  const describe = (list: Puzzle['hints']) => list.map((hint) => JSON.stringify([hint.option_no, hint.stage, hint.text]));
  const [fromOptions, fromHints] = [describe(used), describe(hints)];
  const different = [
    ...used.filter((_, i) => !fromHints.includes(fromOptions[i])),
    ...hints.filter((_, i) => !fromOptions.includes(fromHints[i])),
  ].map((hint) => hint.option_no);
  if (different.length > 0 || used.length !== hints.length) {
    const which = different.length > 0 ? `option ${[...new Set(different)].join(', ')}` : 'the number of hints';
    problems.push(error('hints', `doesn't agree with hint_options (${which}). Give both the same stage and wording.`));
  }
  return problems;
}

function checkLabs(puzzle: Puzzle): Problem[] {
  const problems: Problem[] = [];
  for (const name of repeated(puzzle.labs.map((lab) => lab.panel))) {
    problems.push(error('labs', `has two panels called "${name}". Combine them or rename one.`));
  }
  for (const lab of puzzle.labs) {
    if (lab.values.length === 0) problems.push(error(`lab panel "${lab.panel}"`, 'has no results. Add one or remove the panel.'));
    for (const value of lab.values) {
      const field = `lab "${value.test}" in "${lab.panel}"`;
      if (value.value === null && value.value_text === null) {
        problems.push(error(field, 'has no result. Fill in value or value_text.'));
      }
      const words = [...[value.ref_low, value.ref_high].filter((part) => !isNumber(part)), value.ref_text].filter((part) => part !== null);
      if (words.length > 1) {
        problems.push(error(field, `has more than one normal range in words (${words.join(' and ')}). Put all of it in ref_text and leave the others empty.`));
      }
      if (isNumber(value.ref_low) && isNumber(value.ref_high) && Number(value.ref_low) > Number(value.ref_high)) {
        problems.push(error(field, `has a normal range that runs backwards, ${value.ref_low} to ${value.ref_high}. Swap ref_low and ref_high.`));
      }
    }
  }
  return problems;
}

/** Everything that can be checked in one puzzle without looking at the images. */
export function checkPuzzle(puzzle: Puzzle): Problem[] {
  return [
    ...checkAnswerAndClue(puzzle),
    ...checkPictures(puzzle),
    ...checkHints(puzzle),
    ...checkLabs(puzzle),
    ...emptyStages(puzzle).map((stage): Problem => ({ level: 'note', message: `Nothing new appears on stage ${stage}. That is allowed.` })),
  ];
}

/** Licenses that forbid changes, or forbid commercial use, need Kishan's yes. Radiopaedia gave its own. */
export function checkLicense(source: ImageSource, pictureNo: number): Problem[] {
  const noChanges = /\bND\b|no[- ]?deriv/i.test(source.license);
  const nonCommercial = /\bNC\b|non[- ]?commercial/i.test(source.license);
  const { hostname } = new URL(source.source_page_url);
  const fromRadiopaedia = hostname === 'radiopaedia.org' || hostname.endsWith('.radiopaedia.org');
  if (source.license_confirmed || !(noChanges || (nonCommercial && !fromRadiopaedia))) return [];

  const reason = noChanges ? 'forbids changed copies, and the upload resizes images' : 'forbids commercial use';
  return [error(`picture ${pictureNo}, license`, `${source.license} ${reason}. Use another image, or add "license_confirmed": true to its entry in pathology_sources.json if Kishan is sure.`)];
}
