import { getDayNumber } from '@/lib/gameLogic';
import { previewPicture } from '@/lib/featuredImages';
import { drawTestImage } from '../../../viewer/drawTestImage';

/** As many frames, and as large, as the strips that featured:upload makes. */
const STRIP_FRAMES = 16;
const FRAME_EDGE = 240;

/** Draws the pictures of the invented cases, at the same kind of address as real ones. Development only. */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (process.env.NODE_ENV === 'production') return new Response(null, { status: 404 });

  const { releasedCases } = await import('@/__tests__/fixtures/featured/cases');
  const { path } = await params;
  const cases = releasedCases(getDayNumber());
  const { default: sharp } = await import('sharp');
  const send = (image: Buffer) => new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/webp' } });

  const introduced = cases.find((featuredCase) => featuredCase.preview_path === path.join('/'));
  if (introduced) {
    const picture = previewPicture(introduced.series)!;
    const frames = await Promise.all(
      Array.from({ length: STRIP_FRAMES }, (_, i) => {
        const slice = Math.round((i * (picture.slice_count - 1)) / (STRIP_FRAMES - 1));
        return sharp(Buffer.from(drawTestImage(picture, slice))).resize(FRAME_EDGE, FRAME_EDGE).toBuffer();
      })
    );
    const strip = sharp({ create: { width: FRAME_EDGE * STRIP_FRAMES, height: FRAME_EDGE, channels: 3, background: '#000' } });
    return send(await strip.composite(frames.map((input, i) => ({ input, left: i * FRAME_EDGE, top: 0 }))).webp({ quality: 80 }).toBuffer());
  }

  const folder = path.slice(0, -1).join('/');
  const series = cases.flatMap((featuredCase) => featuredCase.series).find((picture) => picture.storage_prefix === folder);
  const slice = Number(/^(\d{4})\.webp$/.exec(path.at(-1)!)?.[1] ?? NaN);
  if (!series || !(slice < series.slice_count)) return new Response(null, { status: 404 });

  return send(await sharp(Buffer.from(drawTestImage(series, slice))).webp({ quality: 80 }).toBuffer());
}
