import { canPlay, type Library } from '@/lib/anatomy/library';
import { saveSettings } from '@/lib/anatomy/storage';
import { BODY_SYSTEMS, LEVEL_NAMES, SCAN_NAMES, SYSTEM_NAMES, type Filters, type SystemFilter } from '@/lib/anatomy/systems';
import type { Level, ScanType } from '@/types/anatomy';
import AnatomyIcon, { type IconName } from './AnatomyIcon';
import styles from './anatomy.module.css';

const SYSTEM_FILTERS: SystemFilter[] = ['all', 'major', ...BODY_SYSTEMS];
const MSK_FILTERS: [SystemFilter, string][] = [['msk', 'All MSK'], ['bone', 'Bones'], ['muscle', 'Muscles']];
const SCAN_FILTERS: Filters['scan'][] = ['any', 'ct', 'mr', 'xr', 'us'];

interface FilterRowsProps {
  library: Library;
  filters: Filters;
  onChange: (filters: Filters) => void;
}

/** Body system, scan type and difficulty. A choice is kept for the next visit. */
export default function FilterRows({ library, filters, onChange }: FilterRowsProps) {
  const { system, scan, level } = filters;
  const isMsk = ['msk', 'bone', 'muscle'].includes(system);

  const change = (part: Partial<Filters>) => {
    const next = { ...filters, ...part };
    onChange(next);
    saveSettings({ filters: next });
  };
  /** Whether a choice has enough structures, together with the filters it would join. */
  const has = (part: Partial<Filters>) => canPlay(library, { ...filters, ...part });
  const chip = (part: Partial<Filters>, name: string, isOn: boolean, icon?: IconName, className = '') => (
    <button key={name} type="button" className={`${styles.chip} ${className}`} aria-pressed={isOn} disabled={!isOn && !has(part)} onClick={() => change(part)}>
      {icon && <AnatomyIcon name={icon} size={22} />}
      {name}
    </button>
  );

  return (
    <div className="flex flex-col gap-2">
      <section className={styles.filter} role="group" aria-label="Body system">
        <span className={styles.filterName}>Body system</span>
        <div className="min-w-0">
          <div className={styles.systems}>
            {SYSTEM_FILTERS.map((name) => {
              const isOn = name === 'msk' ? isMsk : name === system;
              return (
                <button key={name} type="button" className={styles.system} aria-pressed={isOn} disabled={!isOn && !has({ system: name })} onClick={() => change({ system: name })}>
                  <AnatomyIcon name={name} size={34} />
                  {SYSTEM_NAMES[name]}
                </button>
              );
            })}
          </div>
          {isMsk && (
            <div className={`${styles.chips} pt-2`}>
              {MSK_FILTERS.map(([part, name]) => chip({ system: part }, name, system === part, part as IconName))}
            </div>
          )}
        </div>
      </section>
      <section className={styles.filter} role="group" aria-label="Scan type">
        <span className={styles.filterName}>Scan type</span>
        <div className={styles.chips}>{SCAN_FILTERS.map((type) => chip({ scan: type }, type === 'any' ? 'Any' : SCAN_NAMES[type as ScanType], scan === type))}</div>
      </section>
      <section className={styles.filter} role="group" aria-label="Difficulty">
        <span className={styles.filterName}>Difficulty</span>
        <div className={styles.chips}>{LEVEL_NAMES.map((name, i) => chip({ level: i as Level }, name, level === i, undefined, i < level ? styles.included : ''))}</div>
      </section>
    </div>
  );
}
