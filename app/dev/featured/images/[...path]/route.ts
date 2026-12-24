import { getDayNumber } from '@/lib/gameLogic';
import { drawTestImage } from '../../../viewer/drawTestImage';

/** Draws the pictures of the invented cases, at the same kind of address as real ones. Development only. */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (process.env.NODE_ENV === 'production') return new Response(null, { status: 404 });

  const { releasedCases } = await import('@/__tests__/fixtures/featured/cases');
  const { path } = await params;
  const folder = path.slice(0, -1).join('/');
  const series = releasedCases(getDayNumber())
    .flatMap((featuredCase) => featuredCase.series)
    .find((picture) => picture.storage_prefix === folder);
  const slice = Number(/^(\d{4})\.webp$/.exec(path.at(-1)!)?.[1] ?? NaN);
  if (!series || !(slice < series.slice_count)) return new Response(null, { status: 404 });

  const { default: sharp } = await import('sharp');
  const image = await sharp(Buffer.from(drawTestImage(series, slice))).webp({ quality: 80 }).toBuffer();
  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/webp' } });
}
