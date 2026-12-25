'use client';

import { useState } from 'react';
import { getProgress, TIER_NAMES, type Tier } from '@/lib/anatomy/badges';
import { structureOf, type Library } from '@/lib/anatomy/library';
import type { Counts } from '@/lib/anatomy/storage';
import { BODY_SYSTEMS, SYSTEM_NAMES, systemOf, type Filters } from '@/lib/anatomy/systems';
import type { AnatomyMark, AnatomyStructure, BodySystem, StructureGroup } from '@/types/anatomy';
import AnatomyIcon from './AnatomyIcon';
import Medal from './Medal';
import Meter, { progressText } from './Meter';
import styles from './anatomy.module.css';

const SHOWN = 8;
/** MSK has three lists, so each is shorter. */
const SHOWN_IN_PART = 4;
const MSK_PARTS: [StructureGroup, string][] = [['bone', 'Bones'], ['muscle', 'Muscles'], ['joint', 'Joints']];
const TIERS: Tier[] = [3, 2, 1];

interface StructureShelvesProps {
  library: Library;
  filters: Filters;
  /** The ones that fit the filters. */
  marks: AnatomyMark[];
  counts: Counts;
  /** Starts Learn with this one. */
  onPick: (mark: AnatomyMark) => void;
}

/** All structures: a panel for each body system, with its badge and its names. A tap on a name practices it. */
export default function StructureShelves({ library, filters, marks, counts, onPick }: StructureShelvesProps) {
  const [open, setOpen] = useState<BodySystem[]>([]);
  const progress = getProgress(library, counts);

  /** Each structure once, with its marks. */
  const markOf = new Map<string, AnatomyMark[]>();
  for (const mark of marks) markOf.set(mark.structure, [...(markOf.get(mark.structure) ?? []), mark]);
  const structures = [...markOf.values()].map(([mark]) => structureOf(library, mark)).sort((a, b) => a.name.localeCompare(b.name));
  const right = ({ id }: AnatomyStructure) => counts[id]?.[1] ?? 0;
  const practiced = structures.filter((structure) => right(structure) > 0).length;
  const shelves = BODY_SYSTEMS.map((system) => ({ system, own: structures.filter((structure) => systemOf(structure) === system) })).filter(({ own }) => own.length > 0);

  const names = (system: BodySystem, list: AnatomyStructure[], limit: number) => {
    const shown = open.includes(system) || shelves.length === 1 ? list : list.slice(0, limit);
    return (
      <div className={styles.names}>
        {shown.map((structure) => (
          <button
            key={structure.id}
            type="button"
            className={styles.name}
            data-known={right(structure) > 0 || undefined}
            onClick={() => {
              const own = markOf.get(structure.id)!;
              onPick(own[Math.floor(Math.random() * own.length)]);
            }}
          >
            {structure.name}
            {right(structure) > 0 && (
              <i>
                <span aria-hidden="true">{right(structure)}×</span>
                <span className="sr-only">, right {right(structure)} times</span>
              </i>
            )}
          </button>
        ))}
        {shown.length < list.length && (
          <button type="button" className={styles.link} onClick={() => setOpen([...open, system])}>
            {list.length - shown.length} more<span className="sr-only"> in {SYSTEM_NAMES[system]}</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className={styles.library}>
      <section className={styles.shelves}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-1">
          <h2 className={`${styles.title} text-[24px]`}>{filters.system === 'all' ? 'All structures' : SYSTEM_NAMES[filters.system]}</h2>
          <div className="flex items-center gap-2 text-[15px]">
            {TIERS.map((tier) => (
              <span key={tier} className={`${styles.medal} ${styles[`tier${tier}`]}`}>
                <Medal size={18} />
                {BODY_SYSTEMS.filter((system) => progress[system].tier === tier).length}
                <span className="sr-only">{TIER_NAMES[tier]}</span>
              </span>
            ))}
            <span>
              {practiced} of {structures.length} practiced
            </span>
          </div>
        </div>
        <div className={shelves.length > 1 ? styles.shelfColumns : undefined}>
          {shelves.map(({ system, own }) => (
            <section key={system} className={styles.shelf} aria-label={SYSTEM_NAMES[system]}>
              <div className={styles.shelfTop}>
                <span className={styles.organ}>
                  <AnatomyIcon name={system} size={28} />
                </span>
                <h3 className={styles.title}>{SYSTEM_NAMES[system]}</h3>
                <span className={`${styles.banner} ${styles[`tier${progress[system].tier}`]}`}>
                  <Medal size={18} />
                  {TIER_NAMES[progress[system].tier]}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Meter progress={progress[system]} />
                <span aria-hidden="true" className="whitespace-nowrap text-[14px] tabular-nums text-[#75545a]">
                  {progressText(progress[system])}
                </span>
              </div>
              {system === 'msk'
                ? MSK_PARTS.map(([part, name]) => ({ part, name, list: own.filter(({ groups }) => groups!.find((group) => MSK_PARTS.some(([id]) => id === group)) === part) }))
                    .filter(({ list }) => list.length > 0)
                    .map(({ part, name, list }) => (
                      <div key={part}>
                        <h4 className="mb-2 font-baloo-2 text-[15px] font-bold text-[#75545a]">{name}</h4>
                        {names(system, list, SHOWN_IN_PART)}
                      </div>
                    ))
                : names(system, own, SHOWN)}
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}
