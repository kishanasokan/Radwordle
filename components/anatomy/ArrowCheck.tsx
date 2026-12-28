'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { answerTo, CONFIDENCES, findMissing, highlightAnswerTo, inHighlightOrder, inOrder, notesPath, tally, type ArrowAnswer, type ArrowAnswers, type ArrowNotes, type Confidence, type HighlightAnswer, type HighlightAnswers, type Verdict } from '@/lib/anatomy/arrowCheck';
import { dataUrl } from '@/lib/anatomy/dataUrl';
import { getPicture } from '@/lib/anatomy/pictures';
import type { AnatomyLibrary, AnatomyMark, ScanType } from '@/types/anatomy';
import ArrowCheckScan, { type NewTip } from './ArrowCheckScan';

const LEVELS: Record<Confidence, { name: string; color: string }> = {
  least: { name: 'Least sure', color: 'bg-[#ff8f85] text-black' },
  fairly: { name: 'Fairly sure', color: 'bg-[#fbbf24] text-black' },
  most: { name: 'Most sure', color: 'bg-[#7fd6b0] text-black' },
};
const PLACED = { contributor: 'Radiopaedia contributor', claude: 'Claude', tool: 'Marking tool or open collection' };
const SCANS: Record<ScanType, string> = { ct: 'CT', mr: 'MRI', xr: 'X-ray', fl: 'Fluoro', us: 'Ultrasound' };
const VERDICTS: Record<Verdict, string> = { good: 'Correct', moved: 'Moved', name: 'Wrong name', remove: 'Taken out', unsure: 'Not sure' };

type Show = 'open' | 'missing' | 'highlights' | 'answered' | 'all';
interface Filters {
  level: Confidence | 'all';
  type: ScanType | 'all';
  show: Show;
}

/** Everything that was answered, about arrows and about highlights. */
interface Known {
  arrows: ArrowAnswers;
  highlights: HighlightAnswers;
}

interface Loaded {
  library: AnatomyLibrary;
  notes: ArrowNotes;
}

async function getJson<T>(address: string): Promise<T> {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address}: ${response.status}`);
  return response.json();
}

const button = 'min-h-11 cursor-pointer rounded-xl px-4 font-semibold disabled:cursor-default disabled:opacity-40';
const quiet = `${button} bg-white/12 hover:bg-white/20`;
const select = 'min-h-11 rounded-xl border border-white/25 bg-[#16203a] px-3';

/** Kishan's check of the draft arrows: one at a time, least certain first, with how sure each one is and why. */
export default function ArrowCheck({ base, path }: { base: string; path: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [answers, setAnswers] = useState<ArrowAnswers>({});
  const [highlights, setHighlights] = useState<HighlightAnswers>({});
  const [isFailed, setIsFailed] = useState(false);
  const [filters, setFilters] = useState<Filters>({ level: 'all', type: 'all', show: 'open' });
  /** What is gone through, so that an answer doesn't move the others. */
  const [queue, setQueue] = useState<AnatomyMark[]>([]);
  const [at, setAt] = useState(0);
  const [newTip, setNewTip] = useState<NewTip | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [note, setNote] = useState('');
  const [unsaved, setUnsaved] = useState<string | null>(null);
  const [showTotals, setShowTotals] = useState(false);

  const scans = useMemo(() => new Map(loaded?.library.scans.map((scan) => [scan.id, scan])), [loaded]);
  const structures = useMemo(() => new Map(loaded?.library.structures.map((structure) => [structure.id, structure])), [loaded]);

  const open = useCallback(
    (list: AnatomyMark[], index: number, known: ArrowAnswers) => {
      setAt(index);
      setIsMoving(false);
      setNewTip(null);
      setNote((list[index] && known[list[index].id]?.note) ?? '');
    },
    [],
  );
  const makeQueue = useCallback(
    ({ library, notes }: Loaded, { arrows: known, highlights: knownHighlights }: Known, { level, type, show }: Filters) => {
      const types = new Map(library.scans.map((scan) => [scan.id, scan.type]));
      const missing = findMissing(library.marks, notes, known);
      const isForHighlights = show === 'highlights';
      const list = (isForHighlights ? inHighlightOrder : inOrder)(library.marks, notes).filter((mark) => {
        const about = notes[mark.id];
        const isAnswered = answerTo(mark, notes, known) !== null;
        const isShown = { open: !isAnswered, missing: !isAnswered && missing.has(mark.structure), highlights: highlightAnswerTo(mark.id, notes, knownHighlights) === null, answered: isAnswered, all: true }[show];
        return isShown && (level === 'all' || (isForHighlights ? about.highlight : about)?.level === level) && (type === 'all' || types.get(mark.scan) === type);
      });
      setQueue(list);
      open(list, 0, known);
    },
    [open],
  );

  const load = useCallback(() => {
    Promise.all([getJson<AnatomyLibrary>(dataUrl(base, path)), getJson<ArrowNotes>(dataUrl(base, notesPath(path))), getJson<Known>('/api/anatomy/arrows')]).then(
      ([library, notes, known]) => {
        setLoaded({ library, notes });
        setAnswers(known.arrows);
        setHighlights(known.highlights);
        makeQueue({ library, notes }, known, { level: 'all', type: 'all', show: 'open' });
      },
      () => setIsFailed(true),
    );
  }, [base, path, makeQueue]);
  useEffect(load, [load]);

  const mark = queue[at];
  const scan = mark && scans.get(mark.scan);
  const about = mark && loaded?.notes[mark.id];
  const structure = mark && structures.get(mark.structure);
  const answer = mark && loaded ? answerTo(mark, loaded.notes, answers) : null;
  const old = mark && !answer ? answers[mark.id] : undefined;
  // The whole scan, so that the right place can also be on another image
  const picture = mark && scan ? getPicture(base, scan, { ...mark, from: scan.review.from, to: scan.review.to }) : null;

  const go = (step: number) => {
    const next = Math.min(queue.length - 1, Math.max(0, at + step));
    if (next !== at) open(queue, next, answers);
  };

  const save = async (verdict: Verdict | null) => {
    if (!mark || !about) return;
    const version = path.match(/([0-9a-f]{12})\.json$/)?.[1] ?? '0'.repeat(12);
    const given: ArrowAnswer | null = verdict && {
      verdict,
      ...(note.trim() && { note: note.trim() }),
      shown_image: mark.image,
      shown_tip: about.tip,
      ...(verdict === 'moved' && newTip && { new_image: newTip.image, new_tip: newTip.tip }),
      library: version,
    };
    const before = answers;
    const next = { ...answers };
    if (given) next[mark.id] = given;
    else delete next[mark.id];
    setAnswers(next);
    setUnsaved(null);
    if (given && at < queue.length - 1) open(queue, at + 1, next);
    else {
      setIsMoving(false);
      setNewTip(null);
    }
    try {
      const response = await fetch('/api/anatomy/arrows', { method: 'POST', body: JSON.stringify({ mark: mark.id, answer: given }) });
      if (!response.ok) throw new Error(String(response.status));
    } catch {
      setAnswers((now) => {
        const back = { ...now };
        if (before[mark.id]) back[mark.id] = before[mark.id];
        else delete back[mark.id];
        return back;
      });
      setUnsaved(structures.get(mark.structure)?.name ?? mark.id);
    }
  };

  const saveHighlight = async (verdict: HighlightAnswer['verdict'] | null) => {
    if (!mark || !about?.highlight) return;
    const given = verdict && { verdict, shape: about.highlight.shape };
    const before = highlights;
    const next = { ...highlights };
    if (given) next[mark.id] = given;
    else delete next[mark.id];
    setHighlights(next);
    setUnsaved(null);
    if (given && filters.show === 'highlights' && at < queue.length - 1) open(queue, at + 1, answers);
    try {
      const response = await fetch('/api/anatomy/arrows', { method: 'POST', body: JSON.stringify({ mark: mark.id, highlight: given }) });
      if (!response.ok) throw new Error(String(response.status));
    } catch {
      setHighlights((now) => {
        const back = { ...now };
        if (before[mark.id]) back[mark.id] = before[mark.id];
        else delete back[mark.id];
        return back;
      });
      setUnsaved(structures.get(mark.structure)?.name ?? mark.id);
    }
  };

  const scanView = useRef<{ move: (images: number) => void }>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select'))) return;
      const act: Record<string, () => void> = {
        c: () => void save('good'),
        m: () => setIsMoving(true),
        n: () => void save('name'),
        t: () => void save('remove'),
        u: () => void save('unsure'),
        Enter: () => newTip && void save('moved'),
        Escape: () => {
          setIsMoving(false);
          setNewTip(null);
        },
        ArrowRight: () => go(1),
        ArrowLeft: () => go(-1),
        ArrowDown: () => scanView.current?.move(1),
        ArrowUp: () => scanView.current?.move(-1),
      };
      // Enter on a button presses that button
      if (!act[event.key] || (event.key === 'Enter' && event.target instanceof HTMLButtonElement)) return;
      event.preventDefault();
      act[event.key]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const change = (part: Partial<Filters>) => {
    const next = { ...filters, ...part };
    setFilters(next);
    if (loaded) makeQueue(loaded, { arrows: answers, highlights }, next);
  };

  if (!loaded) {
    return (
      <main className="actual-size grid min-h-dvh place-items-center bg-[#0c1428] p-6 text-center text-white">
        {isFailed ? (
          <div role="alert">
            <p>The arrows didn’t load.</p>
            <button
              type="button"
              className={`${quiet} mt-3`}
              onClick={() => {
                setIsFailed(false);
                load();
              }}
            >
              Try again
            </button>
          </div>
        ) : (
          <p>Loading the arrows…</p>
        )}
      </main>
    );
  }

  const { library, notes } = loaded;
  const highlightAnswer = mark ? highlightAnswerTo(mark.id, notes, highlights) : null;
  const withHighlight = library.marks.filter(({ id }) => notes[id]?.highlight);
  const highlightsGiven = withHighlight.flatMap(({ id }) => highlightAnswerTo(id, notes, highlights) ?? []);
  const highlightsGood = highlightsGiven.filter(({ verdict }) => verdict === 'good').length;
  const all = tally(library.marks, notes, answers);
  const missing = findMissing(library.marks, notes, answers);
  const groups = [
    ...CONFIDENCES.map((level) => ({ name: LEVELS[level].name, marks: library.marks.filter(({ id }) => notes[id]?.level === level) })),
    ...(Object.keys(SCANS) as ScanType[]).map((type) => ({ name: SCANS[type], marks: library.marks.filter((item) => scans.get(item.scan)?.type === type) })),
  ].filter(({ marks }) => marks.length > 0);

  return (
    <main className="actual-size flex min-h-dvh flex-col bg-[#0c1428] text-[15px] text-white lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/15 px-4 py-2">
        <h1 className="text-[18px] font-bold">Check the arrows</h1>
        <button type="button" className={quiet} aria-expanded={showTotals} onClick={() => setShowTotals(!showTotals)}>
          {all.checked.toLocaleString('en')} of {all.total.toLocaleString('en')} checked
        </button>
        <span className="flex flex-wrap gap-2 lg:ml-auto">
          <select aria-label="How sure" className={select} value={filters.level} onChange={(event) => change({ level: event.target.value as Filters['level'] })}>
            <option value="all">Least sure first</option>
            {CONFIDENCES.map((level) => (
              <option key={level} value={level}>
                {LEVELS[level].name}
              </option>
            ))}
          </select>
          <select aria-label="Scan type" className={select} value={filters.type} onChange={(event) => change({ type: event.target.value as Filters['type'] })}>
            <option value="all">All scans</option>
            {Object.entries(SCANS).map(([type, name]) => (
              <option key={type} value={type}>
                {name}
              </option>
            ))}
          </select>
          <select aria-label="Which arrows" className={select} value={filters.show} onChange={(event) => change({ show: event.target.value as Show })}>
            <option value="open">To check</option>
            <option value="missing">Structures not in the game ({missing.size})</option>
            <option value="highlights">Highlights to check ({withHighlight.length - highlightsGiven.length})</option>
            <option value="answered">Checked</option>
            <option value="all">All</option>
          </select>
        </span>
      </header>
      {showTotals && (
        <table className="mx-4 my-3 w-fit text-left tabular-nums [&_td]:pr-6 [&_th]:pr-6">
          <thead>
            <tr>
              <th />
              <th>Arrows</th>
              <th>Checked</th>
              <th>Correct</th>
            </tr>
          </thead>
          <tbody>
            {groups.map(({ name, marks }) => {
              const { total, checked, good } = tally(marks, notes, answers);
              return (
                <tr key={name}>
                  <th className="font-normal">{name}</th>
                  <td>{total}</td>
                  <td>{checked}</td>
                  <td>{checked ? `${Math.round((good / checked) * 100)}%` : 'none yet'}</td>
                </tr>
              );
            })}
            <tr className="border-t border-white/25">
              <th className="font-normal">Highlights</th>
              <td>{withHighlight.length}</td>
              <td>{highlightsGiven.length}</td>
              <td>{highlightsGiven.length ? `${Math.round((highlightsGood / highlightsGiven.length) * 100)}%` : 'none yet'}</td>
            </tr>
          </tbody>
        </table>
      )}
      {unsaved && (
        <p role="alert" className="bg-[#ff8f85] px-4 py-2 font-semibold text-black">
          Your answer for {unsaved} wasn’t saved. Check your connection and answer it again.
        </p>
      )}

      {!picture || !mark || !about ? (
        <p className="p-8 text-center">No arrows here. Pick something else above.</p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="relative h-[52dvh] shrink-0 lg:h-auto lg:flex-1">
            <ArrowCheckScan key={mark.id} ref={scanView} picture={picture} isMoving={isMoving} newTip={newTip} onTip={setNewTip} />
          </div>
          <section aria-label="This arrow" className="flex shrink-0 flex-col gap-3 overflow-y-auto p-4 lg:w-[390px]">
            <div className="flex items-center justify-between gap-2">
              <button type="button" className={quiet} disabled={at === 0} onClick={() => go(-1)}>
                Back
              </button>
              <span className="tabular-nums">
                {(at + 1).toLocaleString('en')} of {queue.length.toLocaleString('en')}
              </span>
              <button type="button" className={quiet} disabled={at === queue.length - 1} onClick={() => go(1)}>
                Skip
              </button>
            </div>
            <div>
              <h2 className="text-[24px] font-bold leading-tight">{structure?.name}</h2>
              <p className="mt-1 text-white/75">{picture.scan.title}</p>
            </div>
            <p>
              <span className={`mr-2 inline-block rounded-md px-2 py-0.5 text-[13px] font-bold ${LEVELS[about.level].color}`}>{LEVELS[about.level].name}</span>
              {about.why}.
            </p>
            {missing.has(mark.structure) && <p>This structure isn’t in the game yet. One correct arrow brings it in.</p>}
            {about.wrote && <p>The contributor’s label says “{about.wrote}”.</p>}
            {answer && (
              <p className="flex flex-wrap items-center gap-x-3 rounded-xl bg-white/10 px-3 py-1">
                Your answer: <b>{VERDICTS[answer.verdict]}</b>
                <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => void save(null)}>
                  Take it back
                </button>
              </p>
            )}
            {old && <p className="rounded-xl bg-white/10 px-3 py-2">This arrow changed after you answered “{VERDICTS[old.verdict]}”, so please look again.</p>}

            {isMoving ? (
              <div className="grid gap-2 rounded-xl border border-[#67e8f9] p-3">
                <p>{newTip ? `The blue arrow is on image ${newTip.image - picture.scan.review.from + 1}. Tap again to change it.` : 'Tap the scan where the arrow should point. You can scroll to another image and zoom first.'}</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className={`${button} bg-[#67e8f9] text-black`} disabled={!newTip} onClick={() => void save('moved')}>
                    Save the move
                  </button>
                  <button
                    type="button"
                    className={quiet}
                    onClick={() => {
                      setIsMoving(false);
                      setNewTip(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className={`${button} col-span-2 bg-[#7fd6b0] py-3 text-black`} onClick={() => void save('good')}>
                  Correct
                </button>
                <button type="button" className={quiet} onClick={() => setIsMoving(true)}>
                  Move the arrow
                </button>
                <button type="button" className={quiet} onClick={() => void save('name')}>
                  Wrong name
                </button>
                <button type="button" className={quiet} onClick={() => void save('remove')}>
                  Take it out
                </button>
                <button type="button" className={quiet} onClick={() => void save('unsure')}>
                  Not sure
                </button>
              </div>
            )}
            {about.highlight && (
              <div role="group" aria-label="Highlight" className="grid gap-2 rounded-xl border border-white/25 p-3">
                <p>
                  <b>Highlight</b> <span className={`mx-1 inline-block rounded-md px-2 py-0.5 text-[13px] font-bold ${LEVELS[about.highlight.level].color}`}>{LEVELS[about.highlight.level].name}</span>
                  {about.highlight.why}.
                </p>
                {highlightAnswer ? (
                  <p className="flex flex-wrap items-center gap-x-3">
                    {highlightAnswer.verdict === 'good' ? 'You said the highlight is good.' : 'You removed the highlight. The arrow stays.'}
                    <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => void saveHighlight(null)}>
                      Undo
                    </button>
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className={quiet} onClick={() => void saveHighlight('good')}>
                      Good highlight
                    </button>
                    <button type="button" className={quiet} onClick={() => void saveHighlight('bad')}>
                      Remove it
                    </button>
                  </div>
                )}
              </div>
            )}
            <label className="grid gap-1">
              Note, saved with your answer about the arrow
              <input className="min-h-11 rounded-xl border border-white/25 bg-[#16203a] px-3" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Such as the right name" />
            </label>
            <p className="flex flex-wrap gap-x-4">
              <a className="flex min-h-11 items-center underline" href={picture.scan.link} target="_blank" rel="noreferrer">
                Open the case
              </a>
              {structure?.learnMore && (
                <a className="flex min-h-11 items-center underline" href={structure.learnMore} target="_blank" rel="noreferrer">
                  Radiopaedia on this structure
                </a>
              )}
            </p>
            <p className="text-[13px] text-white/65">
              Placed by: {PLACED[about.by]}. {picture.scan.credit}. {picture.scan.licence}. {picture.scan.changed}
            </p>
            <p className="hidden text-[13px] text-white/65 lg:block">Keys: C correct, M move, N wrong name, T take out, U not sure, left and right for the arrows, up and down for the images.</p>
          </section>
        </div>
      )}
    </main>
  );
}
