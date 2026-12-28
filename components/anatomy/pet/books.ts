import type { AnatomyStructure } from '@/types/anatomy';
import type { Book } from './HeightChart';

export const bookOf = ({ name, groups }: AnatomyStructure): Book => ({ name, group: groups?.find((group) => group !== 'major') });

/** One book for each point: the newest, because a wrong answer takes one off. */
export const booksFor = (right: Book[], points: number) => (points > 0 ? right.slice(-points) : []);

/** The friend's in Blitz, where only the number is known. */
export const unnamedBooks = (points: number): Book[] => Array.from({ length: Math.max(0, points) }, () => ({ name: '' }));
