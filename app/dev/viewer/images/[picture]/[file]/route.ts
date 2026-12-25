import { drawTestImage } from '../../../drawTestImage';
import { TEST_PICTURES } from '../../../testPictures';

/** Test images at the same kind of address as real ones: /dev/viewer/images/ct/0001.webp. Development only. */
export async function GET(_request: Request, { params }: { params: Promise<{ picture: string; file: string }> }) {
  if (process.env.NODE_ENV === 'production') return new Response(null, { status: 404 });

  const { picture, file } = await params;
  const series = TEST_PICTURES.find(({ storage_prefix }) => storage_prefix === picture);
  const slice = Number(/^(\d{4})\.webp$/.exec(file)?.[1] ?? NaN);
  if (!series || !(slice < series.slice_count)) return new Response(null, { status: 404 });

  const { default: sharp } = await import('sharp');
  const image = await sharp(Buffer.from(drawTestImage(series, slice))).webp({ quality: 80 }).toBuffer();
  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/webp' } });
}
