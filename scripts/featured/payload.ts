import type { FeaturedSeriesKind } from '@/types/featured';
import { isNumber } from './checkPuzzle';
import type { CatalogRow, ImageSource, Puzzle } from './puzzleSchema';

type Origin = 'full_case' | 'generated' | 'mixed';

/**
 * What the puzzle files say about a case, in the form the database function featured_save_case takes.
 * The upload (C04) adds what only it knows: storage_token, reviewed_at and preview_path on the case, and
 * storage_prefix, slice_count, start_slice, width and height on each picture.
 */
export interface CaseContent {
  case: {
    catalog_n: number;
    answer: string;
    vignette_broad: string;
    vignette_narrow: string;
    clue_vignette: 'broad' | 'narrow';
    clue_origin: Origin;
    radiopaedia_rid: number;
    radiopaedia_url: string;
    radiopaedia_title: string;
    case_author: string;
    co_author_credit: string | null;
    doi: string | null;
    study_ids: number[];
    published_on: string | null;
    citation: string;
    citation_full: string;
    category: string | null;
    domain: string | null;
  };
  series: {
    picture_no: number;
    label: string;
    kind: FeaturedSeriesKind;
    stage_order: number;
    study_id: number | null;
    caption: string | null;
    caption_stage_order: number | null;
    caption_origin: Origin | null;
    source_title: string | null;
    source_author: string | null;
    source_url: string | null;
    source_license: string | null;
    source_license_url: string | null;
    source_credit: string | null;
    source_rid: number | null;
  }[];
  hints: {
    option_no: number;
    text: string;
    tag: string;
    modality: string | null;
    origin: Origin;
    stage_order: number | null;
  }[];
  labs: {
    name: string;
    stage_order: number;
    display_order: number;
    values: {
      test: string;
      value: number | null;
      value_text: string | null;
      unit: string | null;
      ref_low: number | null;
      ref_high: number | null;
      ref_text: string | null;
      origin: Origin;
      display_order: number;
    }[];
  }[];
}

function toLabValue(value: Puzzle['labs'][number]['values'][number], index: number) {
  const { ref_low: low, ref_high: high } = value;
  // A range in words, such as "< 10", can sit in any of the three fields. checkPuzzle allows only one.
  const words = [low, high].find((part) => part !== null && !isNumber(part)) ?? null;
  return {
    test: value.test,
    value: value.value,
    value_text: value.value_text,
    unit: value.unit,
    ref_low: isNumber(low) ? Number(low) : null,
    ref_high: isNumber(high) ? Number(high) : null,
    ref_text: value.ref_text ?? words,
    origin: value.origin,
    display_order: index,
  };
}

/** Joins one checked puzzle with its catalog row and the sources of its outside images, by picture number. */
export function toCaseContent(puzzle: Puzzle, catalog: CatalogRow, sources: Map<number, ImageSource>): CaseContent {
  return {
    case: {
      catalog_n: puzzle.catalog_n,
      answer: puzzle.answer,
      vignette_broad: puzzle.vignettes.broad,
      vignette_narrow: puzzle.vignettes.narrow,
      clue_vignette: puzzle.clue.which,
      clue_origin: puzzle.clue.origin,
      radiopaedia_rid: puzzle.rid,
      radiopaedia_url: puzzle.case_url,
      radiopaedia_title: puzzle.title,
      case_author: puzzle.case_author,
      co_author_credit: catalog.co_author_credit,
      doi: puzzle.doi,
      study_ids: catalog.study_ids,
      published_on: catalog.published,
      citation: puzzle.citation,
      citation_full: catalog.citation_full,
      category: catalog.category,
      domain: catalog.domain,
    },
    series: puzzle.series.map((picture) => {
      const caption = puzzle.captions.find((item) => item.picture_no === picture.picture_no);
      const source = sources.get(picture.picture_no);
      return {
        picture_no: picture.picture_no,
        label: picture.label,
        kind: picture.kind,
        stage_order: picture.stage,
        study_id: picture.study_id,
        caption: caption?.text ?? null,
        caption_stage_order: caption?.stage ?? null,
        caption_origin: caption?.origin ?? null,
        source_title: source?.title ?? null,
        source_author: source?.author ?? null,
        source_url: source?.source_page_url ?? null,
        source_license: source?.license ?? null,
        source_license_url: source?.license_url ?? null,
        source_credit: source?.credit ?? null,
        source_rid: source?.rid ?? null,
      };
    }),
    hints: puzzle.hint_options.map(({ option_no, text, tag, modality, origin, stage }) => ({
      option_no,
      text,
      tag,
      modality,
      origin,
      stage_order: stage,
    })),
    labs: puzzle.labs.map((lab, index) => ({
      name: lab.panel,
      stage_order: lab.stage,
      display_order: index,
      values: lab.values.map(toLabValue),
    })),
  };
}
