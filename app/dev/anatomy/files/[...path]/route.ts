import { findBuiltFile } from '@/lib/anatomy/builtFiles';

/**
 * The library to play with on this computer, at the same names as in the image storage: the one from
 * `pnpm anatomy:build` when ANATOMY_DATA_DIR is set, and otherwise an invented one. Development only.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (process.env.NODE_ENV === 'production') return new Response(null, { status: 404 });
  const path = (await params).path.join('/');

  if (process.env.ANATOMY_DATA_DIR) {
    const file = await findBuiltFile(process.env.ANATOMY_DATA_DIR, path);
    if (!file) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(file), { headers: { 'Content-Type': path.endsWith('.json') ? 'application/json' : 'image/webp' } });
  }

  const { inventedFile } = await import('@/__tests__/fixtures/anatomy/inventedLibrary');
  const file = inventedFile(path);
  if (!file) return new Response(null, { status: 404 });
  if ('json' in file) return Response.json(file.json);
  const { default: sharp } = await import('sharp');
  return new Response(new Uint8Array(await sharp(Buffer.from(file.svg)).webp({ quality: 80 }).toBuffer()), { headers: { 'Content-Type': 'image/webp' } });
}
