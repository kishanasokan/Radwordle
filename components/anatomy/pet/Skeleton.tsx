'use client';

import { useEffect, useRef } from 'react';
import type { Act, Mood } from '@/lib/anatomy/pet';
import styles from './pet.module.css';

const INK = '#2b1216';

/** Bones that join up: all the outlines first, then all the fills. */
function Bones({ d, joints = [], width = 5.5 }: { d: string; joints?: [x: number, y: number, r: number][]; width?: number }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={INK} strokeWidth={width + 5} />
      {joints.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r + 2.5} fill={INK} />)}
      <path d={d} className={styles.boneLine} strokeWidth={width} />
      {joints.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} className={styles.bone} />)}
    </g>
  );
}

/** An eye socket with a spark in it. It becomes an arc when he is glad and a star when he is amazed. */
function Socket({ x, y, rx, ry, side }: { x: number; y: number; rx: number; ry: number; side: 1 | -1 }) {
  const outer = x + side * rx * 1.3;
  return (
    <>
      <g className={styles.open}>
        <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={INK} />
        <circle className={styles.pupil} cx={x + rx * 0.25} cy={y - ry * 0.25} r={rx * 0.3} fill="#fff" />
      </g>
      <path className={styles.happy} d={`M${x - rx} ${y + ry * 0.3}Q${x} ${y - ry * 1.15} ${x + rx} ${y + ry * 0.3}`} strokeWidth={rx * 0.6} />
      <path className={styles.star} transform={`translate(${x} ${y}) scale(${rx / 8.5})`} d="M0-12l3.6 8 8.8 1-6.5 5.9 1.8 8.7-7.7-4.4-7.7 4.4 1.8-8.7-6.5-5.9 8.8-1z" />
      <path className={`${styles.lid} ${styles.bone}`} d={`M${outer} ${y - ry * 0.1}L${outer} ${y - ry * 1.35}H${x - side * rx * 1.3}V${y - ry * 1.05}Z`} />
    </>
  );
}

function Teeth({ from, to, y, height, many }: { from: number; to: number; y: number; height: number; many: number }) {
  const width = (to - from) / many;
  return Array.from({ length: many }, (_, i) => <rect key={i} className={styles.bone} x={from + i * width} y={y} width={width} height={height} rx="2" stroke={INK} strokeWidth="2.5" />);
}

function Shoe({ x, side }: { x: number; side: 1 | -1 }) {
  return (
    <>
      <path className={styles.shoe} d={`M${x - side * 6} 130H${x + side * 6}Q${x + side * 10} 137 ${x + side * 19} 139V146H${x - side * 6}Z`} />
      <path d={`M${x - side * 6} 146.5H${x + side * 19}`} stroke={INK} strokeWidth="6" strokeLinecap="round" />
    </>
  );
}

interface SkeletonProps {
  /** Yours is red, a friend's is blue. */
  tone?: 'red' | 'blue';
  mood?: Mood;
  /** Something he does once, each time `beat` changes. */
  act?: Act;
  beat?: number;
  /** His jaw clacks along with a bubble. */
  isTalking?: boolean;
  /** Fallen to pieces. */
  isApart?: boolean;
}

/** Learn Anatomy's skeleton. Only a picture: everything he shows is also on the page in words. */
export default function Skeleton({ tone = 'red', mood = 'calm', act, beat = 0, isTalking = false, isApart = false }: SkeletonProps) {
  const figure = useRef<SVGSVGElement>(null);

  // Starts again from now, also when the last one is still playing
  useEffect(() => {
    const element = figure.current!;
    delete element.dataset.act;
    delete element.dataset.talks;
    void element.getBoundingClientRect();
    if (act) element.dataset.act = act;
    if (isTalking) element.dataset.talks = '';
  }, [act, beat, isTalking]);

  // His eyes follow the mouse
  useEffect(() => {
    const look = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const element = figure.current!;
      const box = element.getBoundingClientRect();
      const [x, y] = [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
      const far = Math.max(140, Math.hypot(x, y)) / 3.2;
      element.style.setProperty('--look-x', `${x / far}px`);
      element.style.setProperty('--look-y', `${y / far}px`);
    };
    window.addEventListener('pointermove', look, { passive: true });
    return () => window.removeEventListener('pointermove', look);
  }, []);

  return (
    <svg ref={figure} viewBox="0 0 120 152" className={styles.figure} data-tone={tone} data-mood={mood} data-apart={isApart || undefined} aria-hidden="true">
      <g className={styles.legs}>
        <Bones d="M54 112L47 126V136M66 112L73 126V136" joints={[[47, 125, 4], [73, 125, 4]]} width={6} />
        <Shoe x={46} side={-1} />
        <Shoe x={74} side={1} />
      </g>
      <g className={styles.torso}>
        <g className={`${styles.arm} ${styles.left}`}>
          <Bones d="M46 82L28 92L20 108" joints={[[28, 92, 4]]} />
          <path className={styles.bone} d="M20 104C12 102 8 108 9 114C5 115 6 121 11 120C13 125 20 125 22 119C28 118 27 108 20 104Z" stroke={INK} strokeWidth="2.5" />
        </g>
        <g className={`${styles.arm} ${styles.right}`}>
          <Bones d="M74 82L92 92L100 108" joints={[[92, 92, 4]]} />
          <path className={styles.bone} d="M100 104C108 102 112 108 111 114C115 115 114 121 109 120C107 125 100 125 98 119C92 118 93 108 100 104Z" stroke={INK} strokeWidth="2.5" />
        </g>
        <Bones d="M60 74V112M46 82Q60 76 74 82M44 91Q60 84 76 91M47 100Q60 94 73 100M50 112H70" joints={[[50, 112, 5], [70, 112, 5]]} />
      </g>
      <g className={styles.skull}>
        <path d="M36 52H84V72Q60 80 36 72Z" fill="#5b0f1c" stroke={INK} strokeWidth="3" />
        <g className={styles.jaw}>
          <path className={styles.bone} d="M33 62Q36 82 60 82T87 62L80 66H40Z" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <Teeth from={42} to={78} y={63} height={7} many={5} />
        </g>
        <path className={styles.bone} d="M60 3C30 3 14 20 16 40C17 50 24 54 33 56V64H87V56C96 54 103 50 104 40C106 20 90 3 60 3Z" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
        <Teeth from={38} to={82} y={57} height={8} many={6} />
        <path d="M27 24Q32 13 43 11" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
        <path d="M82 8L86 16L81 20L86 26" fill="none" stroke={INK} strokeWidth="2.5" />
        <g className={styles.eyes}>
          <Socket x={41} y={36} rx={12} ry={13} side={-1} />
          <Socket x={79} y={36} rx={12} ry={13} side={1} />
        </g>
        <path d="M60 45L55 53Q60 50 65 53Z" fill={INK} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        <path className={styles.sweat} d="M104 10q8 11 0 15-8-4 0-15z" stroke="#3a8fc0" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

/** The head of the T. rex on the height chart. Drawn 120 wide. */
export function SkullOfRex() {
  return (
    <g transform="scale(1.154) translate(-4)">
      <path d="M12 42H72V64L30 66Z" fill="#5b0f1c" stroke={INK} strokeWidth="3" />
      <g fill="#fffaf0" stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
        <path d="M10 60Q8 72 22 73H66Q86 72 86 50L74 48Q72 60 60 61Z" />
        <path d="M16 61L20 53L25 61L30 53L35 61L40 53L45 61L50 53L55 61" strokeWidth="2.5" />
        <path d="M8 34C6 22 20 18 36 19C42 6 60 2 78 5C98 8 106 24 100 40C96 52 86 54 76 50L70 46Q40 50 16 48Q8 46 8 34Z" />
        <path d="M14 47L18 57L23 48L28 58L33 48L38 58L43 48L48 57L53 47" strokeWidth="2.5" />
      </g>
      <path d="M86 22Q94 28 90 38Q82 36 86 22Z" fill={INK} />
      <ellipse cx="19" cy="31" rx="4" ry="3" fill={INK} />
      <circle cx="62" cy="27" r="13" fill={INK} />
      <circle cx="65" cy="24" r="4" fill="#fff" />
    </g>
  );
}
