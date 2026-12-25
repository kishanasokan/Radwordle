import type { FeaturedSeries } from '@/types/featured';

const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string) =>
  rx > 0 && ry > 0 ? `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"/>` : '';

/** 0 before `from`, 1 halfway, 0 after `to`. */
const hump = (at: number, from: number, to: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, (at - from) / (to - from))));

function chest(at: number): string {
  const lung = hump(at, 0.05, 0.92);
  const heart = hump(at, 0.35, 0.8);
  const nodule = hump(at, 0.42, 0.54);
  const vessels = Array.from({ length: 14 }, (_, i) => {
    const angle = i * 2.4 + at * 5;
    const away = 12 + (i % 5) * 11;
    const side = i % 2 ? 128 : 272;
    return ellipse(side + Math.cos(angle) * away * lung, 190 + Math.sin(angle) * away * 1.3 * lung, 3 * lung, 2.5 * lung, '#9a9a9a');
  }).join('');
  return (
    ellipse(200, 200, 186, 132, '#5c5c5c') +
    ellipse(200, 200, 174, 120, '#8f8f8f') +
    ellipse(126, 190, 62 * lung, 84 * lung, '#161616') +
    ellipse(274, 190, 62 * lung, 84 * lung, '#161616') +
    vessels +
    ellipse(218, 188, 58 * heart, 46 * heart, '#b4b4b4') +
    ellipse(286, 150, 15 * nodule, 13 * nodule, '#c9c9c9') +
    ellipse(200, 282, 26, 22, '#eeeeee') +
    ellipse(200, 288, 10, 8, '#6a6a6a')
  );
}

function brain(at: number): string {
  const size = 0.45 + 0.55 * hump(at, -0.15, 1.1);
  const ventricle = hump(at, 0.25, 0.75);
  const lesion = hump(at, 0.45, 0.8);
  return (
    ellipse(200, 200, 142 * size, 178 * size, '#d8d8d8') +
    ellipse(200, 200, 130 * size, 166 * size, '#1c1c1c') +
    ellipse(200, 200, 122 * size, 157 * size, '#7c7c7c') +
    ellipse(200, 200, 1.5, 150 * size, '#3a3a3a') +
    ellipse(182, 195, 12 * ventricle, 40 * ventricle, '#f0f0f0') +
    ellipse(218, 195, 12 * ventricle, 40 * ventricle, '#f0f0f0') +
    ellipse(255, 145, 20 * lesion, 17 * lesion, '#e2e2e2')
  );
}

function radiograph(): string {
  const ribs = Array.from({ length: 8 }, (_, i) => {
    const y = 95 + i * 30;
    return `<path d="M195 ${y} Q110 ${y - 25} 70 ${y + 45} M205 ${y} Q290 ${y - 25} 330 ${y + 45}" stroke="#fff" stroke-opacity=".22" stroke-width="7" fill="none"/>`;
  }).join('');
  return (
    '<path d="M60 400C50 240 60 120 130 90C175 70 182 60 184 10H216C218 60 225 70 270 90C340 120 350 240 340 400Z" fill="#777"/>' +
    '<path d="M184 105C130 90 88 170 82 310C115 330 160 325 184 305Z M216 105C270 90 312 170 318 310C285 330 240 325 216 305Z" fill="#1f1f1f"/>' +
    ellipse(226, 262, 56, 60, '#a9a9a9') +
    '<rect x="188" y="10" width="24" height="390" fill="#c4c4c4"/>' +
    ribs +
    ellipse(120, 165, 13, 12, '#8d8d8d')
  );
}

function slide(): string {
  const cells = Array.from({ length: 90 }, (_, i) => {
    const angle = i * 2.4;
    const away = 20 * Math.sqrt(i);
    return ellipse(200 + Math.cos(angle) * away, 200 + Math.sin(angle) * away, 4 + (i % 3), 4 + (i % 2), '#5c3a83');
  }).join('');
  return '<rect x="-200" y="-200" width="800" height="800" fill="#e7b9cf"/>' + ellipse(215, 200, 130, 130, '#d79bbb') + ellipse(215, 200, 70, 70, '#eec9da') + cells;
}

function pickDrawing({ kind, label }: FeaturedSeries): (at: number) => string {
  if (kind === 'single') return radiograph;
  if (kind !== 'stack') return slide;
  return label.startsWith('MRI') ? brain : chest;
}

/**
 * One image as SVG. It carries film grain, so it downloads and decodes like a real scan, and its own
 * number, so the counter can be checked against the picture.
 */
export function drawTestImage(series: FeaturedSeries, slice: number): string {
  const { slice_count, width, height } = series;
  const at = slice_count > 1 ? slice / (slice_count - 1) : 0.5;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 400 400">
<filter id="grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="${slice}"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 .7 0 0 0 -.25"/></filter>
<rect x="-200" y="-200" width="800" height="800" fill="#000"/>
${pickDrawing(series)(at)}
<rect x="0" y="0" width="400" height="400" filter="url(#grain)" opacity=".35"/>
<text x="200" y="392" text-anchor="middle" fill="#ddd" font-family="monospace" font-size="17">${slice_count > 1 ? slice + 1 : 'TEST'}</text>
</svg>`;
}
