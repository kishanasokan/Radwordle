import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewPicture, sliceUrl, startIndex, thumbUrl } from '@/lib/featuredImages';
import type { CaseDatabase, FullCase, StoredCase } from '@/scripts/featured/caseDatabase';
import { findDifferences } from '@/scripts/featured/differences';
import { createImageStore, type ImageStore } from '@/scripts/featured/imageStore';
import { loadPuzzles } from '@/scripts/featured/loadPuzzles';
import { makePreview, processPicture, spread } from '@/scripts/featured/processImages';
import { uploadCase } from '@/scripts/featured/uploadCase';
import { checkAddresses } from '@/scripts/featured/uploadImages';
import { validFiles, writeFiles, type PuzzleFiles } from '../fixtures/featured/puzzleFiles';

const created: string[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true });
});

/** A black picture with one grey block. `shade` makes each image recognisable. */
const drawing = (width: number, height: number, block: { left: number; top: number; width: number; height: number }, shade = 200) =>
  sharp({ create: { width, height, channels: 3, background: 'black' } })
    .composite([{ input: { create: { width: block.width, height: block.height, channels: 3, background: { r: shade, g: shade, b: shade } } }, left: block.left, top: block.top }])
    .png()
    .toBuffer();

const sizeOf = async (image: Buffer) => {
  const { width, height, format } = await sharp(image).metadata();
  return [width, height, format];
};

const shadeOf = async (image: Buffer) => (await sharp(image).stats()).channels[0].mean;

describe('addresses', () => {
  it('are built from the folder and the image number', () => {
    expect(sliceUrl('featured/c901-abc123/01-ct/v1', 7)).toBe('https://images.radiordle.org/featured/c901-abc123/01-ct/v1/0007.webp');
    expect(thumbUrl('featured/c901-abc123/01-ct/v1')).toBe('https://images.radiordle.org/featured/c901-abc123/01-ct/v1/thumb.webp');
  });

  it('starts in the middle unless the puzzle says where', () => {
    expect(startIndex({ slice_count: 150, start_slice: null })).toBe(75);
    expect(startIndex({ slice_count: 1, start_slice: null })).toBe(0);
    expect(startIndex({ slice_count: 150, start_slice: 0 })).toBe(0);
  });

  it('takes the popup strip from stage 0 only, a stack if there is one', () => {
    const single = { kind: 'single' as const, stage_order: 0 };
    const stack = { kind: 'stack' as const, stage_order: 0 };
    const later = { kind: 'stack' as const, stage_order: 1 };
    expect(previewPicture([later, single, stack])).toBe(stack);
    expect(previewPicture([later, single])).toBe(single);
  });
});

describe('image processing', () => {
  const folder = async (images: Buffer[]) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'images-'));
    created.push(dir);
    return images.map((image, i) => {
      const file = path.join(dir, `${i + 1}.png`);
      fs.writeFileSync(file, image);
      return file;
    });
  };
  const places = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

  it('spreads evenly and keeps the first and the last', () => {
    const chosen = spread(200, 150);
    expect(new Set(chosen).size).toBe(150);
    expect([chosen[0], chosen[149]]).toEqual([0, 199]);
    expect(spread(3, 150)).toEqual([0, 1, 2]);
  });

  it('uses one crop box for the whole series, wide enough for every image', async () => {
    const files = await folder([
      await drawing(200, 200, { left: 50, top: 60, width: 40, height: 20 }),
      await drawing(200, 200, { left: 80, top: 40, width: 60, height: 30 }),
      await drawing(200, 200, { left: 0, top: 0, width: 1, height: 1 }, 5),
    ]);
    const result = await processPicture(files, places(3), 'stack', null);
    // From 50 to 140 across and from 40 to 80 down.
    expect([result.width, result.height]).toEqual([90, 40]);
    for (const image of result.images) expect(await sizeOf(image)).toEqual([90, 40, 'webp']);
  });

  it('pads smaller images to the largest one', async () => {
    const files = await folder([
      await drawing(300, 200, { left: 0, top: 0, width: 300, height: 200 }),
      await drawing(100, 100, { left: 0, top: 0, width: 100, height: 100 }),
    ]);
    const { images } = await processPicture(files, places(2), 'stack', null);
    expect(await sizeOf(images[1])).toEqual([300, 200, 'webp']);
    const { data, info } = await sharp(images[1]).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => data[(y * info.width + x) * info.channels];
    expect(at(10, 100)).toBeLessThan(20);
    expect(at(150, 100)).toBeGreaterThan(180);
  });

  it('makes stacks 768 and single images 1600 at most, and never enlarges', async () => {
    const [large] = await folder([await drawing(2000, 1000, { left: 0, top: 0, width: 2000, height: 1000 })]);
    const stack = await processPicture([large, large], [1, 2], 'stack', null);
    const single = await processPicture([large], [1], 'pathology', null);
    expect([stack.width, stack.height, single.width, single.height]).toEqual([768, 384, 1600, 800]);
    expect(await sizeOf(stack.thumb)).toEqual([160, 80, 'webp']);
  });

  it('turns a photo upright and drops its hidden data', async () => {
    const image = await sharp(await drawing(100, 50, { left: 0, top: 0, width: 100, height: 50 })).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const [file] = await folder([image]);
    const { width, height, images } = await processPicture([file], [1], 'single', null);
    expect([width, height]).toEqual([50, 100]);
    expect((await sharp(images[0]).metadata()).exif).toBeUndefined();
  });

  it('keeps an all-black image whole', async () => {
    const files = await folder([await drawing(30, 20, { left: 0, top: 0, width: 1, height: 1 }, 0)]);
    expect(await processPicture(files, [1], 'single', null)).toMatchObject({ width: 30, height: 20 });
  });

  it('moves the start to the nearest image that is still there', async () => {
    const files = await folder(await Promise.all(places(4).map(() => drawing(8, 8, { left: 0, top: 0, width: 8, height: 8 }))));
    // Images 3 to 8 of the folder were skipped.
    const start = async (wanted: number) => (await processPicture(files, [1, 2, 9, 10], 'stack', wanted)).start_slice;
    expect(await start(10)).toBe(3);
    expect(await start(4)).toBe(1);
    expect(await start(7)).toBe(2);
  });

  it('names a damaged file', async () => {
    const [file] = await folder([Buffer.from('not an image')]);
    await expect(processPicture([file], [1], 'single', null)).rejects.toThrow(/1\.png can't be read.*Download it again/);
  });

  it('makes a strip of at most 16 square frames', async () => {
    const image = await sharp(await drawing(100, 50, { left: 0, top: 0, width: 100, height: 50 })).webp().toBuffer();
    expect(await sizeOf(await makePreview(Array(40).fill(image)))).toEqual([240 * 16, 240, 'webp']);
    expect(await sizeOf(await makePreview([image]))).toEqual([240, 240, 'webp']);
  });
});

/** Files by name. Adding one twice is an error, as in the real storage. */
class MemoryStore implements ImageStore {
  files = new Map<string, Buffer>();
  /** Stops working after this many files. */
  limit = Infinity;
  async list(prefix: string) {
    return new Set([...this.files.keys()].filter((key) => key.startsWith(prefix)));
  }
  async add(key: string, body: Buffer) {
    if (this.files.size >= this.limit) throw new Error('connection lost');
    if (this.files.has(key)) throw new Error(`${key} exists`);
    this.files.set(key, body);
  }
}

function memoryDatabase(names: string[]) {
  const calls: string[] = [];
  let stored: StoredCase | null = null;
  const db = {
    readCase: async () => structuredClone(stored),
    isNewName: async (name: string) => !names.some((known) => known.trim().toLowerCase() === name.toLowerCase()),
    addName: async (name: string) => void (names.push(name), calls.push(`name ${name}`)),
    saveCase: async (full: FullCase) => {
      calls.push('save');
      stored = {
        id: 'id', catalog_n: 901, radiopaedia_title: 'Invented', status: 'draft', release_day: null, case_number: null, ...stored,
        full: structuredClone(full),
      };
    },
  } as unknown as CaseDatabase;
  return { db, calls, names, get: () => stored!, set: (change: Partial<StoredCase>) => void (stored = { ...stored!, ...change }) };
}

describe('uploading a case', () => {
  let dataDir: string;
  let files: PuzzleFiles;
  let store: MemoryStore;
  let database: ReturnType<typeof memoryDatabase>;
  let confirm: ReturnType<typeof vi.fn<(question: string) => Promise<boolean>>>;
  let lines: string[];

  const series = (): PuzzleFiles['puzzles'][number][] => files.puzzles[0].series;
  const file = (name: string) => path.join(dataDir, 'cases', name);
  const savePuzzles = () => fs.writeFileSync(path.join(dataDir, 'puzzles.json'), JSON.stringify(files.puzzles));
  const upload = () =>
    uploadCase(loadPuzzles(dataDir).cases[0], { db: database.db, store, imageBase: 'http://images.test', confirm, log: (line) => lines.push(line) });

  beforeEach(async () => {
    files = validFiles();
    dataDir = writeFiles(files);
    created.push(dataDir);
    const paint = async (folder: string, count: number, name = (i: number) => `${i}.jpg`) => {
      for (let i = 1; i <= count; i++) {
        fs.writeFileSync(file(`${folder}/${name(i)}`), await drawing(20, 20, { left: 0, top: 0, width: 20, height: 20 }, 40 + 15 * i));
      }
    };
    await paint('W01-c901/01 CT Axial', 12);
    await paint('W01-c901/02 CT Axial', 3);
    await paint('W01-c901/03 Pathology slide', 1, () => 'slide.PNG');

    store = new MemoryStore();
    database = memoryDatabase(['Invented Diagnosis Beta ']);
    confirm = vi.fn(async () => true);
    lines = [];
    vi.stubGlobal('fetch', async (address: string) => {
      const body = store.files.get(address.replace('http://images.test/', ''));
      return new Response(body && new Uint8Array(body), { status: body ? 200 : 404, headers: { 'content-type': body ? 'image/webp' : 'text/html' } });
    });
  });

  it('uploads the kept images and saves where they are', async () => {
    expect(await upload()).toBe('saved');
    const { full } = database.get();
    const token = full.case.storage_token;
    expect(token).toMatch(/^[a-z0-9]{6}$/);
    expect(full.series.map((picture) => [picture.storage_prefix, picture.slice_count, picture.start_slice])).toEqual([
      [`featured/c901-${token}/01-ct-axial/v1`, 9, null],
      [`featured/c901-${token}/02-ct-axial/v1`, 3, null],
      [`featured/c901-${token}/03-pathology-slide/v1`, 1, null],
    ]);
    // 13 images, 3 thumbnails and the strip.
    expect(store.files.size).toBe(17);
    expect(await shadeOf(store.files.get(`${full.series[0].storage_prefix}/0000.webp`)!)).toBeCloseTo(40 + 15 * 3, -1);
    expect(full.case.preview_path).toBe(`featured/c901-${token}/preview-v1.webp`);
    // The name was there with other capitals and a space at the end.
    expect(database.calls).toEqual(['save']);
  });

  it('does nothing the second time', async () => {
    await upload();
    const before = new Map(store.files);
    expect(await upload()).toBe('unchanged');
    expect(store.files).toEqual(before);
    expect(database.calls).toEqual(['save']);
  });

  it('puts a changed picture in a new version and leaves the old one', async () => {
    await upload();
    const before = new Map(store.files);
    fs.writeFileSync(file('W01-c901/01 CT Axial/5.jpg'), await drawing(20, 20, { left: 0, top: 0, width: 20, height: 20 }, 255));
    expect(await upload()).toBe('saved');
    const { full } = database.get();
    expect(full.series.map((picture) => picture.storage_prefix.slice(-2))).toEqual(['v2', 'v1', 'v1']);
    expect(full.case.preview_path).toMatch(/preview-v2\.webp$/);
    for (const [key, body] of before) expect(store.files.get(key)).toBe(body);
  });

  it('makes a new version when only skip_slices or the start changes', async () => {
    await upload();
    Object.assign(series()[0], { skip_slices: [[1, 4]], slices_kept: 8 });
    savePuzzles();
    await upload();
    expect(database.get().full.series[0]).toMatchObject({ storage_prefix: expect.stringMatching(/v2$/), slice_count: 8 });

    series()[0].start_slice = 5;
    savePuzzles();
    await upload();
    expect(database.get().full.series[0]).toMatchObject({ storage_prefix: expect.stringMatching(/v3$/), start_slice: 0 });
  });

  it('keeps the address when only a label changes', async () => {
    await upload();
    const { storage_prefix } = database.get().full.series[1];
    series()[1].label = 'CT Coronal';
    savePuzzles();
    await upload();
    expect(database.get().full.series[1]).toMatchObject({ label: 'CT Coronal', storage_prefix });
    expect(store.files.size).toBe(17);
  });

  it('leaves the database alone when it stops halfway, and then goes on where it was', async () => {
    store.limit = 5;
    database.names.length = 0;
    await expect(upload()).rejects.toThrow('connection lost');
    expect(database.calls).toEqual([]);
    const before = new Map(store.files);

    store.limit = Infinity;
    expect(await upload()).toBe('saved');
    for (const [key, body] of before) expect(store.files.get(key)).toBe(body);
    expect(store.files.size).toBe(17);
    expect(database.calls).toEqual(['name Invented diagnosis beta', 'save']);
  });

  it('never reuses a version when upload.json is lost', async () => {
    await upload();
    const token = database.get().full.case.storage_token;
    fs.rmSync(file('W01-c901/upload.json'));
    expect(await upload()).toBe('saved');
    const { full } = database.get();
    expect(full.series[0].storage_prefix).toBe(`featured/c901-${token}/01-ct-axial/v2`);
    expect(full.case.preview_path).toMatch(/preview-v2\.webp$/);
  });

  it('uploads the same addresses to a second storage', async () => {
    await upload();
    const first = store;
    store = new MemoryStore();
    database = memoryDatabase([]);
    await upload();
    expect([...store.files.keys()].sort()).toEqual([...first.files.keys()].sort());
  });

  it('keeps what was typed into the database', async () => {
    await upload();
    const { full } = database.get();
    database.set({ full: { ...full, case: { ...full.case, condition_description: 'Typed by hand', editor_notes: 'A note' } } });
    series()[1].label = 'CT Coronal';
    savePuzzles();
    await upload();
    expect(database.get().full.case).toMatchObject({ condition_description: 'Typed by hand', editor_notes: 'A note' });
  });

  it('shows text changes to a scheduled case and asks before saving', async () => {
    await upload();
    database.set({ status: 'scheduled', release_day: 342, case_number: 1 });
    series()[1].label = 'CT Coronal';
    savePuzzles();

    confirm.mockResolvedValueOnce(false);
    expect(await upload()).toBe('skipped');
    expect(lines.join('\n')).toContain('picture 2, label: "CT Axial" → "CT Coronal"');
    expect(database.calls).toEqual(['save']);

    expect(await upload()).toBe('saved');
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('does not save when an image does not load at the site address', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    const { state } = await (await import('@/scripts/featured/uploadImages')).uploadImages(loadPuzzles(dataDir).cases[0], store, null);
    await expect(checkAddresses(state, [1, 2, 3], 'http://images.test', [])).rejects.toThrow(/0000\.webp doesn't load \(status 200, text\/html\)/);
  });
});

describe('differences', () => {
  it('names hints and lab results, and tells text from image places', () => {
    const base = {
      case: { answer: 'A', preview_path: 'v1' },
      series: [],
      hints: [{ option_no: 3, stage_order: 1 }],
      labs: [{ name: 'CBC', stage_order: 0, values: [{ test: 'WBC', value: 5 }] }],
    } as unknown as FullCase;
    const after = structuredClone(base) as FullCase;
    after.hints[0].stage_order = null;
    after.labs[0].values[0].value = 6;
    after.case.preview_path = 'v2';
    expect(findDifferences(base, after)).toEqual({
      text: ['hint option 3, stage_order: 1 → null', 'lab panel "CBC", result 1, value: 5 → 6'],
      images: ['preview_path: "v1" → "v2"'],
    });
    expect(findDifferences(base, base)).toEqual({ text: [], images: [] });
  });
});

describe('the storage client', () => {
  const KEY = 'featured/c901-abc123/01-ct/v1/0000.webp';
  let server: http.Server;
  let requests: { method?: string; url?: string; headers: http.IncomingHttpHeaders }[];
  let existing: Map<string, string>;
  let store: ImageStore;

  beforeEach(async () => {
    requests = [];
    existing = new Map();
    server = http.createServer((req, res) => {
      requests.push({ method: req.method, url: req.url, headers: req.headers });
      req.resume().on('end', () => {
        const etag = existing.get(req.url!.split('?')[0]);
        if (req.method === 'HEAD') return res.writeHead(200, { etag: `"${etag}"` }).end();
        if (etag) return res.writeHead(412).end('<Error><Code>PreconditionFailed</Code></Error>');
        res.writeHead(200).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    store = createImageStore({ endpoint: `http://127.0.0.1:${port}`, bucket: 'bucket', accessKeyId: 'a', secretAccessKey: 'b' });
  });

  afterEach(() => void server.close());

  it('sends new files with the type and caching the site needs, and only if the name is free', async () => {
    await store.add(KEY, Buffer.from('image'));
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('PUT');
    expect(requests[0].url).toMatch(new RegExp(`^/bucket/${KEY}`));
    expect(requests[0].headers).toMatchObject({
      'content-type': 'image/webp',
      'cache-control': 'public, max-age=31536000, immutable',
      'if-none-match': '*',
    });
  });

  it('accepts its own file from an earlier attempt, and reports another one', async () => {
    existing.set(`/bucket/${KEY}`, createHash('md5').update('image').digest('hex'));
    await expect(store.add(KEY, Buffer.from('image'))).resolves.toBeUndefined();
    await expect(store.add(KEY, Buffer.from('other'))).rejects.toThrow('already exists with another image');
  });

  it.each(['daily.webp', 'featured/other.webp', '../daily.webp', 'featured/c901-abc123/../../daily.webp', 'featured/c901-abc123/01-ct/v1/0000.png'])(
    'refuses to upload %s',
    async (key) => {
      await expect(store.add(key, Buffer.from('image'))).rejects.toThrow('Refused');
      expect(requests).toHaveLength(0);
    },
  );

  it('lists nothing but a case folder', async () => {
    await expect(store.list('')).rejects.toThrow('Refused');
    await expect(store.list('featured/')).rejects.toThrow('Refused');
    expect(requests).toHaveLength(0);
  });
});
