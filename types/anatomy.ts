/** Learn Anatomy's library (ANATOMY_PLAN.md §5, §6). `scripts/anatomy` builds it, and the game only reads it. */

export type ScanType = 'ct' | 'mr' | 'xr' | 'us';

/** The body systems that have a badge. */
export type BodySystem = 'neuro' | 'hn' | 'card' | 'chest' | 'gi' | 'gu' | 'vasc' | 'spine' | 'msk';

/** Where a structure is listed. Bones, muscles and joints are the three parts of MSK. */
export type StructureGroup = Exclude<BodySystem, 'msk'> | 'bone' | 'muscle' | 'joint' | 'major';

/** 0 is Pre-med, 1 Medical student, 2 Resident. Each level includes the ones below it. */
export type Level = 0 | 1 | 2;

/** Why a guess is close: it is wider than the answer, a piece of it, or a neighbour or look-alike. */
export type CloseReason = 'broad' | 'part' | 'near';

/** A name a player can type. */
export interface AnatomyName {
  id: string;
  name: string;
  /** Other names that are just as right. */
  also: string[];
  /** Left and right are different structures, such as the gastric arteries. Otherwise the side is ignored. */
  sided?: boolean;
  close: [id: string, why: CloseReason][];
}

/** A name in the library. Without `groups` it is only something to type, such as "Ventricle", and never an answer. */
export interface AnatomyStructure extends AnatomyName {
  /** The first one is where the structure is listed and which badge it counts for. */
  groups?: StructureGroup[];
  level?: Level;
}

export interface AnatomyScan {
  id: string;
  type: ScanType;
  /** What a screen reader says, such as "Abdomen MRI, axial". */
  title: string;
  /** The folder of its images and highlights in the image storage. */
  folder: string;
  width: number;
  height: number;
  credit: string;
  link: string;
  licence: string;
  /** What was done to the images, which some licences ask to say. */
  changed: string;
}

/** One structure highlighted in one scan. Image numbers count from 0 in the whole scan. */
export interface AnatomyMark {
  id: string;
  scan: string;
  structure: string;
  /** The name of its highlight file, without .json. */
  file: string;
  /** The image a question opens on. */
  image: number;
  /** The images that show the structure. */
  first: number;
  last: number;
  /** The images a player can scroll through. */
  from: number;
  to: number;
}

export interface AnatomyLibrary {
  structures: AnatomyStructure[];
  scans: AnatomyScan[];
  marks: AnatomyMark[];
}

/** The highlight of one mark, in the pixels of the scan's images. */
export type AnatomyHighlight =
  /** An SVG path for each image that shows the structure. */
  | { outlines: Record<number, string> }
  /** The arrow's tip, and the side it comes from: `fromX: 1, fromY: -1` is from the top right. Shown on the mark's own image. */
  | { arrow: { x: number; y: number; fromX: number; fromY: number } };
