'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import type { Pet } from '@/hooks/useAnatomyPet';
import { headHeight, heightAt, LANDMARKS, lineFor, oddThingAt, pileHeight } from '@/lib/anatomy/pet';
import type { StructureGroup } from '@/types/anatomy';
import { LANDMARK_ART, ODD_ART } from './art';
import Skeleton from './Skeleton';
import styles from './pet.module.css';

/** A right answer. A friend's in Blitz has no name. */
export interface Book {
  name: string;
  group?: StructureGroup;
}

interface HeightChartProps {
  pet: Pet;
  tone?: 'red' | 'blue';
  /** What he stands on, the newest last. */
  books: Book[];
  best?: number;
  /** The other player's points, as a line at the height of their head. */
  rival?: { name: string; points: number };
  /** The run is over, and everything comes down. */
  isLost?: boolean;
}

const COLORS = ['#cf2439', '#2f66bd', '#407763', '#b06d08', '#6b3fa0', '#c9552a', '#1f7a8c', '#b8457a', '#3f51b5', '#7a5230'];
/** A long run costs nothing, because only the last few things are on the page. */
const KEPT = 12;
/** He stands this high in the picture before the view follows him up. */
const FOLLOW_FROM = 190;
const FALL_MS = 700;
const CM_PER_FOOT = 30.48;
/** Where the sky has turned into space. */
const SPACE_FROM = 12_600;
/** Where five of the things lie after a fall. */
const HEAP = [[-150, 0, -6], [10, 0, 5], [-110, 26, 14], [-20, 30, -16], [-170, 40, 38]];

const vars = (values: Record<string, number | string>) => values as CSSProperties;
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const leanOf = (place: number) => Math.round(Math.sin(place * 2.4) * Math.min(12, 4 + place / 2));

/** The name on one or two lines, whichever leaves the letters larger. */
function linesOf(title: string): string[] {
  if (title.length <= 14 || !title.includes(' ')) return [title];
  const words = title.split(' ');
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  return splits.reduce((best, split) => (Math.max(...split.map((line) => line.length)) < Math.max(...best.map((line) => line.length)) ? split : best));
}

function BookArt({ name, group, height }: Book & { height: number }) {
  const seed = Array.from(name).reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  const width = 174 + (seed % 4) * 6;
  const x = (200 - width) / 2;
  const lines = linesOf(name.toUpperCase());
  const size = Math.min(lines.length > 1 ? 13.5 : 20, ((width - 58) * 1.6) / Math.max(...lines.map((line) => line.length)));
  return (
    <>
      <rect x={x} y="1.5" width={width} height={height - 3} rx="6" fill={COLORS[seed % COLORS.length]} />
      <path d={`M${x + 36} 2V${height - 2}M${x + width - 10} 2V${height - 2}`} stroke="#fff" strokeOpacity=".55" />
      {group && <image href={`/anatomy/icons/${group === 'joint' ? 'msk' : group}.svg`} x={x + 7} y={height / 2 - 12} width="24" height="24" className={styles.bookIcon} />}
      {lines.map((line, i) => (
        <text key={line} x={x + 36 + (width - 46) / 2} y={height / 2 + size * 0.36 + (i - (lines.length - 1) / 2) * size * 1.02} textAnchor="middle" fontSize={size} fill="#fff" stroke="none" className={styles.label}>
          {line}
        </text>
      ))}
    </>
  );
}

function Thing({ place, book }: { place: number; book?: Book }) {
  const odd = oddThingAt(place);
  const height = heightAt(place);
  return (
    <svg viewBox={`0 0 200 ${height}`} className={`${styles.thing} ${styles.drawn}`}>
      {odd ? ODD_ART[odd.id] : <BookArt name={book?.name ?? ''} group={book?.group} height={height} />}
    </svg>
  );
}

/** Beside the pile at its true height, with as much of its body as the view can show. */
function Landmark({ id, cm }: { id: (typeof LANDMARKS)[number]['id']; cm: number }) {
  const { width, height, over, body, art } = LANDMARK_ART[id];
  const y = cm + over - height;
  const from = Math.max(0, y - 1500);
  return (
    <>
      <div className={styles.landmarkBody} style={{ ...vars({ '--y': from, '--h': y - from + 2, '--w': body.width, '--r': body.right }), background: body.background }} />
      <div className={styles.landmark} style={vars({ '--y': y, '--w': width })}>
        <svg viewBox={`0 0 ${width} ${height}`}>{art}</svg>
      </div>
    </>
  );
}

const CLOUDS = range(0, 10).map((i) => ({ x: [14, 58, -8, 40, 66][i % 5], y: 760 + i * i * 62 + i * 420, width: 90 + ((i * 37) % 60) }));

/**
 * The skeleton on his pile, in front of a height chart. One unit is one cm, so everything is its true size.
 * A picture only: its words and numbers are beside it as text.
 */
export default function HeightChart({ pet, tone = 'red', books, best = 0, rival, isLost = false }: HeightChartProps) {
  /** A lost point takes the top one off, and the others stay where they are. */
  const [stack, setStack] = useState(books);
  if (books.length < stack.length) setStack(stack.slice(0, books.length));
  else if (books.length > stack.length) setStack([...stack, ...books.slice(stack.length - books.length)]);
  const [opened] = useState(books.length);

  const [hasLanded, setHasLanded] = useState(false);
  useEffect(() => {
    if (!isLost) return;
    const timer = setTimeout(() => setHasLanded(true), FALL_MS);
    return () => clearTimeout(timer);
  }, [isLost]);

  const count = stack.length;
  const y = pileHeight(count);
  const view = isLost ? 0 : Math.max(0, y - FOLLOW_FROM);
  // While he falls, both ends are on the page
  const seenFrom = hasLanded ? 0 : Math.max(0, y - FOLLOW_FROM);
  const firstFoot = Math.max(1, Math.floor((seenFrom - 100) / CM_PER_FOOT));
  const feet = new Set([...(isLost ? range(1, 24) : []), ...range(firstFoot, firstFoot + 34)]);
  const near = hasLanded ? 0 : y;
  const landmarks = LANDMARKS.filter(({ cm }) => cm > near - 260 && cm < near + 330).slice(-2);
  const says = hasLanded ? lineFor('fall', count) : isLost ? undefined : pet.says;

  return (
    <div className={styles.chart} aria-hidden="true" data-lost={isLost || undefined} data-landed={hasLanded || undefined}>
      <div className={styles.sky} style={{ backgroundPositionY: `${100 - Math.min(1, view / SPACE_FROM) * 100}%` }} />
      <div className={styles.stars} style={{ opacity: view > SPACE_FROM * 0.85 ? 1 : 0 }} />
      <div className={styles.ruler} />
      <div className={styles.world} style={vars({ '--view': view })}>
        {CLOUDS.filter((cloud) => Math.abs(cloud.y - seenFrom) < 900).map((cloud) => (
          <svg key={cloud.y} viewBox="0 0 120 60" className={styles.cloud} style={{ ...vars({ '--y': cloud.y, '--w': cloud.width }), left: `${cloud.x}%` }}>
            <path d="M22 56C4 56 2 34 20 32C20 12 48 6 58 20C76 8 100 18 98 36C118 36 116 56 100 56Z" fill="#fff" fillOpacity=".9" />
          </svg>
        ))}
        {landmarks.toReversed().map(({ id, cm }) => <Landmark key={id} id={id} cm={cm} />)}
        {[...feet].map((foot) => (
          <i key={foot} className={styles.foot} style={vars({ '--y': foot * CM_PER_FOOT })}>
            {foot}
          </i>
        ))}
        <div className={styles.floor} />
        {best > 0 && (
          <div className={styles.mark} data-passed={count > best || undefined} style={vars({ '--y': headHeight(best) })}>
            <b>Best {best}</b>
          </div>
        )}
        {rival && (
          <div className={styles.mark} data-tone={tone === 'red' ? 'blue' : 'red'} style={vars({ '--y': headHeight(Math.max(0, rival.points)) })}>
            <b>{rival.name}</b>
          </div>
        )}
        {isLost && (
          <div className={styles.heap}>
            {HEAP.slice(0, count).map(([x, up, turn], i) => (
              <div key={i} style={vars({ '--x': x, '--y': up, '--turn': `${turn}deg` })}>
                <Thing place={count - 1 - i} book={stack[count - 1 - i]} />
              </div>
            ))}
          </div>
        )}
        <div className={styles.pile} style={vars({ '--sway': isLost ? 0 : rival ? 0.6 : Math.min(2.2, count * 0.09), '--pivot': view })}>
          {range(Math.max(0, count - KEPT), count).map((place) => (
            <div
              key={place}
              className={`${styles.item} ${place >= opened ? styles.new : ''}`}
              style={vars({ '--x': leanOf(place), '--y': pileHeight(place), '--from': place % 2 ? 1 : -1, '--away': `${((place * 97) % 360) - 180}px`, '--turn': `${((place * 131) % 500) - 250}deg` })}
            >
              <Thing place={place} book={stack[place]} />
            </div>
          ))}
          <div className={styles.climber} style={vars({ '--x': isLost ? 18 : count > 0 ? leanOf(count - 1) : 0, '--y': isLost ? 12 : y })}>
            {says && (
              <p key={hasLanded ? 'fall' : pet.beat} className={styles.bubble} data-tone={tone} data-stays={hasLanded || undefined}>
                {says}
              </p>
            )}
            <div className={styles.poke} onClick={pet.poke}>
              <Skeleton tone={tone} mood={pet.mood} act={isLost ? undefined : pet.act} beat={pet.beat} isTalking={says !== undefined} isApart={hasLanded} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
