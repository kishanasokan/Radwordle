'use client';

import { useState, ReactNode, CSSProperties } from 'react';
import Image from 'next/image';
import { Download } from 'lucide-react';
import Panel from './ui/Panel';

/**
 * Install (PWA) instructions screen.
 *
 * A mobile-first "Add to Home Screen" walkthrough with a Safari / Chrome tab
 * switcher and three illustrated step cards per browser. The steps use real
 * (cropped) device screenshots with red pointer arrows drawn in code over the
 * relevant control. Nothing here animates continuously.
 *
 * NOTE: the screenshots were captured against a local dev address
 * (192.168.1.98:3000). Re-capture them on https://radiordle.org before this
 * ships so users don't see a dev URL / "Not Secure" warning.
 */

type Browser = 'safari' | 'chrome';

/* ---- Red hand-drawn pointer arrow ---- */
function RedArrow({
  style,
  flip = false,
  rotate = 0,
  width = 80,
}: {
  style?: CSSProperties;
  flip?: boolean;
  rotate?: number;
  width?: number;
}) {
  return (
    <svg
      viewBox="0 0 100 60"
      width={width}
      style={{
        position: 'absolute',
        filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.55))',
        transform: `rotate(${rotate}deg)${flip ? ' scaleX(-1)' : ''}`,
        ...style,
      }}
    >
      <defs>
        <marker id="rh" markerWidth="7" markerHeight="7" refX="4" refY="3.5" orient="auto">
          <path d="M0,0 L7,3.5 L0,7 z" fill="#ef4444" />
        </marker>
      </defs>
      <path d="M4 30 Q 45 8, 88 28" fill="none" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" markerEnd="url(#rh)" />
    </svg>
  );
}

/* ---- A cropped device screenshot with an optional pointer arrow overlay ---- */
interface Arrow {
  style: CSSProperties;
  flip?: boolean;
  rotate?: number;
  width?: number;
}
function Shot({ src, w, h, arrow }: { src: string; w: number; h: number; arrow?: Arrow }) {
  return (
    <div className="relative bg-black">
      <Image src={src} alt="" width={w} height={h} className="block w-full h-auto" />
      {arrow && <RedArrow style={arrow.style} flip={arrow.flip} rotate={arrow.rotate} width={arrow.width} />}
    </div>
  );
}

/* ---- Step card ---- */
function StepCard({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <Panel card className="p-4 sm:p-5">
      <div className="flex items-center gap-3 mb-3.5">
        <span className="flex items-center justify-center flex-shrink-0 w-[34px] h-[34px] rounded-full bg-amber font-baloo-2 font-extrabold text-[17px] leading-none text-ink">
          {n}
        </span>
        <h3 className="font-baloo-2 font-extrabold text-[19px] leading-tight">{title}</h3>
      </div>
      <div className="rounded-xl overflow-hidden border-2 border-line">{children}</div>
    </Panel>
  );
}

/* ---- Steps per browser ---- */
function SafariSteps() {
  return (
    <>
      <StepCard n="1" title="Tap the Share icon">
        <Shot src="/install/safari-1-share.webp" w={593} h={710}
          arrow={{ style: { top: '1%', right: '46%' }, flip: true, width: 74 }} />
      </StepCard>
      <StepCard n="2" title="Tap “Add to Home Screen”">
        <Shot src="/install/safari-2-add.webp" w={850} h={620}
          arrow={{ style: { top: '66%', right: '40%' }, flip: true, width: 82 }} />
      </StepCard>
      <StepCard n="3" title="Tap “Add”">
        <Shot src="/install/safari-3-confirm.webp" w={920} h={720} />
      </StepCard>
    </>
  );
}

function ChromeSteps() {
  return (
    <>
      <StepCard n="1" title="Tap Share, then “Add to Home Screen”">
        <Shot src="/install/chrome-2-add.webp" w={850} h={535}
          arrow={{ style: { top: '20%', right: '40%' }, flip: true, width: 82 }} />
      </StepCard>
      <StepCard n="2" title="Tap “Add”">
        <Shot src="/install/chrome-3-confirm.webp" w={920} h={720} />
      </StepCard>
    </>
  );
}

function TabBtn({ label, icon, active, onClick }: { label: string; icon: ReactNode; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        'flex-1 flex items-center justify-center gap-2 h-11 rounded-xl border-2 font-baloo-2 font-bold text-[15px] ' +
        'cursor-pointer touch-manipulation active:translate-y-px motion-reduce:active:translate-y-0 ' +
        (active ? 'border-amber bg-amber text-ink' : 'border-line bg-panel text-white hover:bg-hover')
      }
    >
      {icon}
      {label}
    </button>
  );
}

export default function InstallScreen() {
  const [tab, setTab] = useState<Browser>('safari');

  return (
    <main className="w-full max-w-[512px] mx-auto px-4 pt-6 pb-28">
      <div className="flex flex-col items-center text-center">
        <span className="flex items-center justify-center w-[62px] h-[62px] mb-3 rounded-2xl border-2 border-line bg-panel text-amber">
          <Download size={30} aria-hidden="true" />
        </span>
        <h2 className="font-baloo-2 font-extrabold text-[27px] sm:text-[32px] leading-[1.05]">Install Radiordle</h2>
        <p className="mt-2 max-w-[340px] text-[15px] leading-[1.45] text-muted text-balance">
          Add Radiordle to your home screen for a full-screen, app-like experience.
        </p>
      </div>

      {/* Stays at the top while the steps scroll */}
      <div className="sticky top-0 z-10 flex gap-2 -mx-4 px-4 py-3 mt-2 bg-ground">
        <TabBtn label="Safari" active={tab === 'safari'} onClick={() => setTab('safari')} icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="m15.5 8.5-2 5-5 2 2-5z" fill="currentColor" stroke="none" /></svg>} />
        <TabBtn label="Chrome" active={tab === 'chrome'} onClick={() => setTab('chrome')} icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><circle cx="12" cy="12" r="3.2" /><path d="M12 8.8h8.5M8.8 13.6 4.6 6.7M15.2 13.6l-4.2 7.3" /></svg>} />
      </div>

      {/* Steps (key re-mounts to replay the fade on tab switch) */}
      <div key={tab} className="space-y-4 pt-1 animate-backdrop-fade">
        {tab === 'safari' ? <SafariSteps /> : <ChromeSteps />}
        <p className="pt-1 text-center text-[13px] leading-[1.5] text-muted">
          Once installed, open Radiordle right from your home screen — no browser bars.
        </p>
      </div>
    </main>
  );
}
