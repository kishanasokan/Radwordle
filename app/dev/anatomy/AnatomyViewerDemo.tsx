'use client';

import { useEffect, useState } from 'react';
import AnatomyViewer from '@/components/anatomy/AnatomyViewer';
import { getPicture } from '@/lib/anatomy/pictures';
import type { AnatomyLibrary } from '@/types/anatomy';

/** Looks through the marks one by one, with the highlight on or off. */
export default function AnatomyViewerDemo({ base }: { base: string }) {
  const [library, setLibrary] = useState<AnatomyLibrary | null>(null);
  const [at, setAt] = useState(0);
  const [showHighlight, setShowHighlight] = useState(true);

  useEffect(() => {
    fetch(`${base}/anatomy/library/current.json`).then(async (response) => setLibrary(await response.json()));
  }, [base]);
  if (!library) return null;

  const mark = library.marks[at];
  const scan = library.scans.find(({ id }) => id === mark.scan)!;
  const button = 'min-h-11 rounded-xl bg-[#cf2439] px-4 font-bold text-white disabled:opacity-40';
  return (
    <main data-mode="anatomy" className="min-h-screen bg-white text-[#2b1216]">
      <div className="actual-size mx-auto max-w-[620px] space-y-4 p-5">
        <h1 className="font-baloo-2 text-[24px] font-extrabold leading-tight">{library.structures.find(({ id }) => id === mark.structure)!.name}</h1>
        <div className="relative aspect-square overflow-hidden rounded-[18px]">
          <AnatomyViewer key={mark.id} picture={getPicture(base, scan, mark)} showHighlight={showHighlight} />
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={button} disabled={at === 0} onClick={() => setAt(at - 1)}>Back</button>
          <button type="button" className={button} disabled={at === library.marks.length - 1} onClick={() => setAt(at + 1)}>Next</button>
          <button type="button" className={button} aria-pressed={showHighlight} onClick={() => setShowHighlight(!showHighlight)}>Highlight</button>
          <select aria-label="Mark" value={at} onChange={(event) => setAt(Number(event.target.value))} className="min-h-11 min-w-0 rounded-xl border-2 px-2">
            {library.marks.map(({ id, structure }, i) => <option key={id} value={i}>{structure}</option>)}
          </select>
        </div>
        <p className="text-[14px]">{scan.title} · {scan.credit} · {scan.licence}</p>
      </div>
    </main>
  );
}
