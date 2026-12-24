'use client';

import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import { copyText, downloadText } from '@/lib/share';

const toFile = (code: string) => `Your Radiordle sync code

${code}

To see your progress on another device, open radiordle.org/sync there and type this code.
Keep it somewhere safe. Anyone with the code can open your progress.
`;

/** A code that was just made. This is the only time that it can be shown. */
export default function NewCode({ code, onDone }: { code: string; onDone: () => void }) {
  const [saved, setSaved] = useState('');
  const [name, secret] = [code.slice(0, -14), code.slice(-14)];

  return (
    <>
      <Panel card className="flex flex-col gap-4 p-5">
        <p data-testid="sync-code" className="select-all text-center font-baloo-2 font-extrabold text-[27px] sm:text-[34px] leading-[1.2] tracking-[0.5px] break-words">
          {name}
          <span className="inline-block whitespace-nowrap">{secret}</span>
        </p>
        <div>
          <div className="flex flex-wrap gap-3">
            <Button
              size="lg"
              variant="quiet"
              className="flex-1"
              icon={saved === 'Copied' ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
              onClick={async () => setSaved((await copyText(code)) ? 'Copied' : 'This browser can’t copy it. Select the code above, or write it down.')}
            >
              Copy
            </Button>
            <Button
              size="lg"
              variant="quiet"
              className="flex-1"
              icon={<Download size={18} aria-hidden="true" />}
              onClick={() => {
                downloadText('radiordle-sync-code.txt', toFile(code));
                setSaved('Saved as radiordle-sync-code.txt');
              }}
            >
              Download
            </Button>
          </div>
          <p role="status" className="mt-2.5 empty:mt-0 text-center text-[14px] leading-[1.45] text-muted">
            {saved}
          </p>
        </div>
      </Panel>
      <div className="flex flex-col gap-2 text-center text-[15px] leading-[1.5] text-white/85">
        <p>
          <strong className="text-white">Keep this somewhere safe.</strong> Anyone with the code can open your progress, and we can’t show it again.
        </p>
        <p>To see your progress on another device, open Save progress there and type this code.</p>
      </div>
      <Button size="lg" onClick={onDone}>
        I’ve saved my code
      </Button>
    </>
  );
}
