import { z } from 'zod';

/**
 * The shape of the files in the local puzzle folder (plan §4.3). Each message finishes a sentence that
 * starts with the field's name. Checks that compare fields with each other are in checkPuzzle.ts.
 */

const text = z.string('is missing').trim().min(1, 'is empty');

/** Text that may be left out. Empty text becomes null. */
const optionalText = z
  .string('must be text')
  .nullish()
  .transform((value) => value?.trim() || null);

const webAddress = z.url({ protocol: /^https?$/, error: 'must be a full web address, such as https://…' });

const wholeNumber = (min: number, max = Number.MAX_SAFE_INTEGER) => {
  const message = max === Number.MAX_SAFE_INTEGER ? `must be a whole number, ${min} or more` : `must be a whole number from ${min} to ${max}`;
  return z.int(message).min(min, message).max(max, message);
};

/** A Radiopaedia number. The files hold these as text. */
const idNumber = z
  .union([z.string(), z.number()], 'is missing')
  .transform((value) => String(value).trim())
  .pipe(z.string().regex(/^\d+$/, 'must contain digits only').transform(Number));

const optionalIdNumber = z
  .union([z.string(), z.number()], 'must contain digits only')
  .nullish()
  .transform((value) => String(value ?? '').trim() || null)
  .pipe(z.string().regex(/^\d+$/, 'must contain digits only').transform(Number).nullable());

const origin = z
  .enum(['case', 'full_case', 'generated', 'mixed'], 'must be case, generated or mixed')
  .transform((value) => (value === 'case' ? 'full_case' : value));

const series = z.object({
  picture_no: wholeNumber(1, 99),
  label: text,
  kind: z.enum(['stack', 'single', 'pathology', 'gross'], 'must be stack, single, pathology or gross'),
  stage: wholeNumber(0, 5),
  needs_source: z.boolean('must be true or false'),
  study_id: optionalIdNumber,
  slices: wholeNumber(1),
  start_slice: wholeNumber(1).nullish().transform((value) => value ?? null),
  // Both are required, so a misspelled skip_slices can't quietly let the skipped images back in.
  skip_slices: z.array(z.tuple([wholeNumber(1), wholeNumber(1)], 'must hold [from, to] pairs'), 'must be a list, [] when nothing is skipped'),
  slices_kept: wholeNumber(0),
});

const caption = z.object({
  picture_no: wholeNumber(1, 99),
  stage: wholeNumber(0, 5),
  text,
  origin,
});

const hint = z.object({
  option_no: wholeNumber(1, 10),
  stage: wholeNumber(1, 5).nullable(),
  text,
  tag: z.enum(['IMG', 'HX', 'EXAM', 'LAB', 'PATH', 'PROC', 'MGMT', 'EPI', 'MECH'], 'is not one of the known hint tags'),
  modality: optionalText,
  origin,
});

const range = z
  .union([z.string(), z.number()], 'must be text')
  .nullish()
  .transform((value) => String(value ?? '').trim() || null);

const labValue = z.object({
  test: text,
  value: z.number('must be a number or null').nullable(),
  value_text: optionalText,
  unit: optionalText,
  ref_low: range,
  ref_high: range,
  ref_text: optionalText,
  origin,
});

export const puzzleSchema = z.object({
  week: wholeNumber(1),
  catalog_n: wholeNumber(1, 999),
  title: text,
  rid: idNumber,
  case_url: webAddress,
  doi: optionalText,
  case_author: text,
  citation: text,
  answer: text,
  // Not trimmed: it is the exact row of the guess list, and some of those end in a space.
  conditions_name: z.string('must be text or null').nullable(),
  clue: z.object(
    {
      which: z.enum(['broad', 'narrow'], 'must be broad or narrow'),
      text,
      origin,
    },
    'is missing',
  ),
  vignettes: z.object({ broad: text, narrow: text }, 'is missing'),
  series: z.array(series, 'is missing'),
  captions: z.array(caption, 'must be a list'),
  hints: z.array(hint, 'must be a list'),
  hint_options: z.array(hint, 'must be a list'),
  labs: z.array(z.object({ panel: text, stage: wholeNumber(0, 5), values: z.array(labValue, 'is missing') }), 'must be a list'),
});

export type Puzzle = z.infer<typeof puzzleSchema>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `7 Dec 2025` becomes `2025-12-07`. Null when it isn't a real date. */
function toIsoDate(value: string): string | null {
  const [, day, month, year] = value.match(/^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/) ?? [];
  const date = new Date(Date.UTC(Number(year), MONTHS.indexOf(month), Number(day)));
  return MONTHS.includes(month) && date.getUTCDate() === Number(day) ? date.toISOString().slice(0, 10) : null;
}

/** One row of radiopaedia_featured_catalog.csv, where every value is text. */
export const catalogRowSchema = z.object({
  rid: idNumber,
  co_author_credit: optionalText,
  study_ids: z.string('column is missing').transform((value, context) => {
    const ids = value.split(';').map((id) => id.trim()).filter(Boolean);
    if (ids.every((id) => /^\d+$/.test(id))) return ids.map(Number);
    context.addIssue({ code: 'custom', message: 'must be numbers separated by ;' });
    return z.NEVER;
  }),
  published: z.string('column is missing').transform((value, context) => {
    if (value.trim() === '') return null;
    const date = toIsoDate(value.trim());
    if (date) return date;
    context.addIssue({ code: 'custom', message: 'must be a date such as 7 Dec 2025' });
    return z.NEVER;
  }),
  citation_full: text,
  category: optionalText,
  domain: optionalText,
});

export type CatalogRow = z.infer<typeof catalogRowSchema>;

/** One entry of pathology_sources.json: where an image from outside the case came from. */
export const sourceSchema = z.object({
  title: optionalText,
  author: optionalText,
  source_page_url: webAddress,
  license: text,
  license_url: webAddress.nullish().transform((value) => value ?? null),
  credit: text,
  rid: optionalIdNumber,
  /** Kishan sets this to true to allow a license that would otherwise stop the case. */
  license_confirmed: z.boolean('must be true or false').default(false),
});

export type ImageSource = z.infer<typeof sourceSchema>;
