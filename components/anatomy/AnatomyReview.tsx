'use client';

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import type { Library } from '@/lib/anatomy/library';
import { AREA_NAMES, AREAS, countPlaces, findScan, itemsOf, placeOn, placesOn, reviewUrl, type ReviewItem, type ReviewStart } from '@/lib/anatomy/review';
import { getSettings, saveSettings } from '@/lib/anatomy/storage';
import { LEVEL_NAMES, SCAN_NAMES } from '@/lib/anatomy/systems';
import { clampSlice } from '@/lib/viewer';
import type { AnatomyReview as ReviewFile, Level, ScanType } from '@/types/anatomy';
import AnatomyIcon from './AnatomyIcon';
import LearnMore from './LearnMore';
import ReviewScan from './ReviewScan';
import styles from './anatomy.module.css';

const TYPES = Object.keys(SCAN_NAMES) as ScanType[];
const SCROLL_KEYS: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

interface AnatomyReviewProps {
  library: Library;
  start: ReviewStart;
  /** Where the button at the top goes, such as "Learn Anatomy". */
  backTo: string;
  onBack: () => void;
}

/**
 * Review mode (ANATOMY_PLAN.md §4): scroll through a scan with its structures named. Nothing is asked or counted, and only the highlight's button is remembered.
 * It lies over the screen it was opened from, which stays as it was.
 */
export default function AnatomyReview({ library, start, backTo, onBack }: AnatomyReviewProps) {
  const [level, setLevel] = useState(start.level);
  const [opened, setOpened] = useState<ReviewStart>(start);
  const [loaded, setLoaded] = useState<{ scan: string; file: ReviewFile } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** The image on screen, or null for the one with the most names. */
  const [at, setAt] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(start.structure ?? null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [showHighlight, setShowHighlight] = useState(() => getSettings().showHighlight ?? false);
  const back = useRef<HTMLButtonElement>(null);

  const scan = library.scans.get(opened.scan)!;
  const area = library.review.find((entry) => entry.scan === scan.id)?.area;

  const load = useCallback(() => {
    let isGone = false;
    fetch(reviewUrl(library.base, scan))
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((file: ReviewFile) => !isGone && setLoaded({ scan: scan.id, file }))
      .catch(() => !isGone && setFailed(scan.id));
    return () => {
      isGone = true;
    };
  }, [library, scan]);
  useEffect(load, [load]);
  useEffect(() => back.current?.focus({ preventScroll: true }), []);

  const file = loaded?.scan === scan.id ? loaded.file : null;
  const all = useMemo(() => (file ? itemsOf(library, scan, file) : []), [library, scan, file]);
  const items = useMemo(() => all.filter(({ structure }) => (structure.level ?? 0) <= level), [all, level]);
  const reach = file?.reach ?? 0;
  const counts = useMemo(() => countPlaces(items, scan.review, reach), [items, scan, reach]);
  const { from } = scan.review;
  const slice = clampSlice(at ?? (opened.image !== undefined ? opened.image - from : counts.indexOf(Math.max(...counts))), counts.length);
  const places = placesOn(items, from + slice, reach);
  const here = new Set(places.map(({ item }) => item.id));
  const pickedItem = items.find(({ id }) => id === picked);
  const active = hovered && here.has(hovered) ? hovered : picked;

  const toggleHighlight = () => {
    setShowHighlight(!showHighlight);
    saveSettings({ showHighlight: !showHighlight });
  };
  const hasHighlights = items.some(({ outlines }) => outlines);

  const goTo = (next: number) => {
    setAt(clampSlice(next, counts.length));
    setHovered(null);
  };
  const open = (id: string | null) => {
    if (!id || id === scan.id) return;
    setOpened({ scan: id, level });
    setAt(null);
    setPicked(null);
    setHovered(null);
    setFailed(null);
  };
  /** Shows a structure, on its best image if it isn't on this one. A second time lets go of it. */
  const pick = (item: ReviewItem) => {
    const isHere = placeOn(item, from + slice, reach) !== null;
    setPicked(picked === item.id && isHere ? null : item.id);
    if (!isHere) goTo(item.image - from);
    // The image stays on screen also when more names come or go
    else setAt(slice);
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') {
      if (picked) setPicked(null);
      else onBack();
    } else if (event.key.toLowerCase() === 'h' && hasHighlights) toggleHighlight();
    else if (SCROLL_KEYS[event.key] && !(event.target instanceof HTMLInputElement)) {
      event.preventDefault();
      goTo(slice + SCROLL_KEYS[event.key]);
    }
  });
  useEffect(() => {
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const row = (item: ReviewItem) => (
    <li key={item.id}>
      <button
        type="button"
        className={styles.reviewName}
        aria-pressed={item.id === picked}
        data-on={item.id === active || undefined}
        onClick={() => pick(item)}
        onPointerEnter={(event) => event.pointerType === 'mouse' && here.has(item.id) && setHovered(item.id)}
        onPointerLeave={() => setHovered(null)}
      >
        {item.structure.name}
      </button>
    </li>
  );
  const elsewhere = items.filter(({ id }) => !here.has(id));

  return (
    <div className={styles.review} role="dialog" aria-modal="true" aria-label="Review">
      <header className={`${styles.bar} ${styles.reviewBar}`}>
        <button ref={back} type="button" className={styles.reviewBack} onClick={onBack}>
          <ChevronLeft size={22} strokeWidth={2.6} aria-hidden="true" />
          <span className={styles.wideOnly}>{backTo}</span>
          <span className={styles.phoneOnly}>Back</span>
        </button>
        <h1 className={`${styles.title} text-[26px]`}>Review</h1>
      </header>
      <main className={styles.reviewMain}>
        <section className={styles.pickers} aria-label="Choose a scan">
          <div className={styles.pickerRow}>
            <div className={styles.picker} role="group" aria-label="Scan type">
              <span className={`${styles.filterName} ${styles.wideOnly}`}>Scan type</span>
              <div className={styles.reviewChips}>
                {TYPES.filter((type) => findScan(library, type)).map((type) => (
                  <button key={type} type="button" className={styles.chip} aria-pressed={scan.type === type} onClick={() => open(scan.type === type && area ? scan.id : findScan(library, type, area) ?? findScan(library, type))}>
                    {SCAN_NAMES[type]}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.picker} role="group" aria-label="Difficulty">
              <span className={`${styles.filterName} ${styles.wideOnly}`}>Difficulty</span>
              <div className={styles.reviewChips}>
                {LEVEL_NAMES.map((name, i) => (
                  <button
                    key={name}
                    type="button"
                    className={`${styles.chip} ${i < level ? styles.included : ''}`}
                    aria-pressed={level === i}
                    onClick={() => {
                      setAt(slice);
                      setLevel(i as Level);
                    }}
                  >
                    {name === 'Medical student' ? (
                      <>
                        <span className={styles.wideOnly}>Medical student</span>
                        <span className={styles.phoneOnly}>Med student</span>
                      </>
                    ) : (
                      name
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className={styles.areas} role="group" aria-label="Body area">
            {AREAS.map((name) => ({ name, id: findScan(library, scan.type, name) })).filter(({ id }) => id).map(({ name, id }) => (
              <button key={name} type="button" className={styles.system} aria-pressed={id === scan.id} onClick={() => open(id)}>
                <AnatomyIcon name={`areas/${name}`} size={30} />
                {AREA_NAMES[name]}
              </button>
            ))}
          </div>
        </section>

        <div className={styles.reviewGrid}>
          <ReviewScan
            key={scan.id}
            base={library.base}
            scan={scan}
            slice={slice}
            places={places}
            counts={counts}
            active={active}
            showHighlight={showHighlight}
            onHighlight={hasHighlights ? toggleHighlight : null}
            onSlice={goTo}
            onPick={(id) => pick(items.find((item) => item.id === id)!)}
            onHover={setHovered}
          />
          <aside className={styles.reviewSide} aria-label="Structures">
            <div className="px-4 pb-2 pt-3.5">
              <h2 className={`${styles.title} text-[20px]`}>{scan.title}</h2>
              {file && (
                <p className="text-[14px] text-[#75545a]">
                  {items.length} {items.length === 1 ? 'structure' : 'structures'} at this level
                </p>
              )}
            </div>
            {failed === scan.id && !file && (
              <div role="alert" className="flex flex-col items-start gap-2 px-4 py-2">
                The names didn’t load.
                <button
                  type="button"
                  className={styles.button}
                  onClick={() => {
                    setFailed(null);
                    load();
                  }}
                >
                  Try again
                </button>
              </div>
            )}
            <div className={styles.reviewNames} tabIndex={-1}>
              {places.length > 0 && (
                <>
                  <h3>On this image</h3>
                  <ul>{items.filter(({ id }) => here.has(id)).map(row)}</ul>
                </>
              )}
              {elsewhere.length > 0 && (
                <>
                  <h3>Elsewhere in this scan</h3>
                  <ul>{elsewhere.map(row)}</ul>
                </>
              )}
            </div>
            {pickedItem && (
              <div className={styles.picked}>
                <strong role="status">{pickedItem.structure.name}</strong>
                <div className="flex flex-wrap items-center gap-2">
                  {!here.has(pickedItem.id) && (
                    <button type="button" className={styles.chip} onClick={() => goTo(pickedItem.image - from)}>
                      Show it
                    </button>
                  )}
                  <LearnMore structure={pickedItem.structure} />
                </div>
              </div>
            )}
            <p className={styles.reviewCredit}>
              {scan.credit}.{' '}
              <a href={scan.link} target="_blank" rel="noopener noreferrer">
                Source
              </a>
              , {scan.licence}. {scan.changed}
            </p>
          </aside>
        </div>
      </main>
    </div>
  );
}
