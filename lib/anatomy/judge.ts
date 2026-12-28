import type { AnatomyName, CloseHint, CloseReason } from '@/types/anatomy';

/** What a yellow message is about. `cousin` is another one of the same group, and `inside` a part that the arrow lies on. The words are in `wording.ts`. */
export type Hint = CloseHint | 'inside' | 'unfinished' | 'cousin' | 'position' | 'size' | 'number' | 'partial' | 'spelling';

/**
 * Judges a typed answer against the structure on screen (ANATOMY_PLAN.md §3, Answer rules). It runs the same
 * in the browser and on a server. The daily's answer check is a different one.
 */
export interface Judgement {
  /** Close gives another try. Empty is a guess without a single letter or number. */
  result: 'right' | 'close' | 'wrong' | 'empty';
  /** Only with close: why. */
  why?: CloseReason | 'spelling' | 'partial';
  /** Only with close: what to tell the player. It never gives the answer away. */
  hint?: Hint;
  /** The name the guess was read as. */
  matched?: string;
}

export type Judge = (answerId: string, typed: string) => Judgement;

interface NameForm {
  ws: string[];
  k: string;
  j: string;
}

interface Entry {
  id: string;
  name: string;
  sided: boolean;
  close: Map<string, CloseReason>;
  hint: Map<string, CloseHint | undefined>;
  names: NameForm[];
}

/** The list words a typed word can be read as, with how far off it is. */
interface Readings {
  words: Map<string, number>;
  best: number;
}

const SIDES = new Set(['left', 'right']);
const SKIP = new Set(['the', 'of', 'a', 'an', 'and', 'in', 'to', 'for', 'at', 'on', 'muscle', 'bone', 'gland', 'structure', 'side', 'sided', 'its', 'is', 'it', 'human', 'normal', 'bilateral']);
const FILLER = new Set(['the', 'of', 'a', 'an', 'and', 'in', 'to', 'for', 'at', 'on', 'is', 'it', 'its']);

// Shorthand, spelling families and word forms that mean the same thing.
const SAME: Record<string, string> = {
  lt: 'left', rt: 'right', sup: 'superior', inf: 'inferior', ant: 'anterior', post: 'posterior', lat: 'lateral', med: 'medial',
  prox: 'proximal', dist: 'distal', art: 'artery', arteries: 'artery', veins: 'vein', nerves: 'nerve', lig: 'ligament', ligaments: 'ligament',
  vert: 'vertebra', vertebrae: 'vertebra', vertebral: 'vertebra', mm: 'muscle', nn: 'nerve', ext: 'external', int: 'internal', cn: 'cranial nerve',
  menisci: 'meniscus', meniscal: 'meniscus', bronchi: 'bronchus', bronchial: 'bronchus', gyri: 'gyrus', sulci: 'sulcus', nuclei: 'nucleus', ganglia: 'ganglion',
  femoral: 'femur', humeral: 'humerus', fibular: 'peroneal', tibial: 'tibia', radial: 'radius', ulnar: 'ulna', scapular: 'scapula',
  clavicular: 'clavicle', patellar: 'patella', sacral: 'sacrum', sternal: 'sternum', mandibular: 'mandible', maxillary: 'maxilla', iliac: 'ilium', ischial: 'ischium', pubic: 'pubis',
  renal: 'kidney', hepatic: 'liver', splenic: 'spleen', gastric: 'stomach', pancreatic: 'pancreas', vesical: 'bladder', uterine: 'uterus', ovarian: 'ovary',
  cardiac: 'heart', aortic: 'aorta', tracheal: 'trachea', esophageal: 'esophagus', duodenal: 'duodenum', cecal: 'cecum', rectal: 'rectum', prostatic: 'prostate',
  cerebellar: 'cerebellum', thalamic: 'thalamus', pontine: 'pons', calcaneal: 'calcaneus', talar: 'talus', coeliac: 'celiac', gray: 'grey', forth: '4',
};
// "bone", "of" and so on are skipped, so word forms can be joined up safely; the builder checks that no two structures collide.
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];

const LAST_LETTER: Record<string, string> = { a: 'artery', v: 'vein', n: 'nerve', m: 'muscle' };

// "fith" and "secod" still read as numbers.
function ordinal(t: string): number {
  const i = ORD.indexOf(t); if (i >= 0 || t.length < 4 || !/^[fsten]/.test(t) || t.endsWith('eth')) return i + 1;
  const c = ORD.filter((o) => o !== 'first' && distance(t, o, 1) <= 1); return c.length === 1 ? ORD.indexOf(c[0]) + 1 : 0;
}
function words(s: string): string[] {
  const w = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’](s\b)?/g, '')
    .replace(/\bcn([ivx]+|\d+)\b/g, 'cn $1').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < w.length; i++) {
    let t = w[i];
    const prev = out[out.length - 1];
    if (/^\d+(st|nd|rd|th)$/.test(t)) t = String(parseInt(t, 10));
    else if (ordinal(t)) t = String(ordinal(t));
    else if (ROMAN.includes(t) && (t.length > 1 || ['nerve', 'segment', 'cranial', 'cn', 'lobule'].includes(prev))) t = String(ROMAN.indexOf(t) + 1);
    if (/^\d+$/.test(t) && /^[ctls]$/.test(w[i - 1] || '')) { out[out.length - 1] = w[i - 1] + t; continue; } // "L 4"
    if (i && i === w.length - 1 && w.length > 1) t = LAST_LETTER[t] || t; // "renal a."
    out.push(...(t === 'cn' ? ['cranial', 'nerve'] : [t]));
  }
  return out;
}
const spell = (t: string) => t.replace(/^oe/, 'e').replace(/oe(?=so|de)/g, 'e').replace(/ae/g, 'e').replace(/oesoph/, 'esoph').replace(/aemi/, 'emi');
function canon(t: string): string {
  t = spell(t);
  if (SAME[t]) return SAME[t];
  if (t.length > 4 && /[^s]s$/.test(t) && !/(us|is|as|os|ps)$/.test(t)) { t = t.slice(0, -1); if (SAME[t]) return SAME[t]; }
  return t;
}
// How a word sounds, roughly: xiphoid = zyphoid, sphenoid = sfenoid.
const sound = (t: string) => t.replace(/ph/g, 'f').replace(/^x/, 'z').replace(/y/g, 'i').replace(/ch|ck|c(?![eih])|q/g, 'k').replace(/c/g, 's').replace(/rh/g, 'r').replace(/(.)\1/g, '$1');

// Opposite beginnings are different places, not slips: intrahepatic and extrahepatic.
const OPPOSITES = [['intra', 'extra'], ['supra', 'infra'], ['infra', 'intra'], ['supra', 'extra'], ['pre', 'post'], ['endo', 'ecto'], ['epi', 'hypo']];
const isOpposite = (a: string, b: string) =>
  OPPOSITES.some(([x, y]) => (a.startsWith(x) && b.startsWith(y) && a.length > x.length + 3) || (a.startsWith(y) && b.startsWith(x) && b.length > x.length + 3));

function distance(a: string, b: string, max: number): number { // letters added, dropped, changed or swapped
  if (isOpposite(a, b)) return max + 1;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2: number[] = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
      if (c[j] < low) low = c[j];
    }
    if (low > max) return max + 1;
    p2 = p; p = c;
  }
  return p[b.length];
}
// Slips allowed in a word. Short words and anything with a number must be exact.
const slips = (t: string) => (/\d/.test(t) || t.length < 4 ? 0 : t.length < 6 ? 1 : t.length < 9 ? 2 : 3);

export function makeJudge(list: AnatomyName[]): Judge {
  const E = new Map<string, Entry>(), byKey = new Map<string, string[]>(), byJoin = new Map<string, string[]>(), byLit = new Map<string, string[]>(), vocab = new Set<string>();
  const keyOf = (ws: string[]) => [...ws].sort().join(' ');
  // Two readings of a name: every word that matters, and the same without optional words such as "muscle".
  const parse = (s: string) => {
    const all = words(s).flatMap((t) => canon(t).split(' '));
    const full = all.filter((t) => !FILLER.has(t)).map((t, i, x) => (t === 'fibula' && x.length > 1 ? 'peroneal' : t));
    const short = full.filter((t) => !SKIP.has(t));
    return { full: full.length ? full : all, short: short.length ? short : full };
  };
  const drop = (ws: string[]) => { const n = ws.filter((t) => !SIDES.has(t)); return n.length ? n : ws; };
  const maybe: [Entry, string[]][] = [];
  const add = (m: Map<string, string[]>, k: string, id: string) => { const x = m.get(k); if (!x) m.set(k, [id]); else if (!x.includes(id)) x.push(id); };
  const addName = (o: Entry, ws: string[]) => {
    const k = keyOf(ws), j = ws.join('');
    if (o.names.some((x) => x.k === k)) return;
    o.names.push({ ws, k, j }); add(byKey, k, o.id); if (!ws.some((t) => /^\d+$/.test(t))) add(byJoin, j, o.id); ws.forEach((t) => vocab.add(t));
  };
  for (const e of list) {
    const o: Entry = { id: e.id, name: e.name, sided: !!e.sided, close: new Map(e.close.map(([x, w]) => [x, w])), hint: new Map(e.close.map(([x, , h]) => [x, h])), names: [] };
    for (const n of [e.name, ...e.also]) {
      add(byLit, words(n).join(' '), o.id);
      const { full, short } = parse(n);
      addName(o, full); if (short.length < full.length) maybe.push([o, short]);
    }
    E.set(e.id, o);
  }
  // The short reading counts only where no other structure already has that name: "temporal muscle" is not "temporal".
  const claims = new Map<string, string[]>(); maybe.forEach(([o, ws]) => add(claims, keyOf(ws), o.id));
  for (const [o, ws] of maybe) { const k = keyOf(ws); if (claims.get(k)!.length === 1 && (byKey.get(k) || []).every((x) => x === o.id)) addName(o, ws); }
  const V = [...vocab].map((v) => [v, sound(v), v] as const);
  for (const [form, w] of Object.entries(SAME)) if (form.length > 3 && vocab.has(w)) V.push([form, sound(form), w] as const); // so a slip in "ulnar" still reads as ulna
  const cache = new Map<string, Readings>();
  // Cost of reading typed word t as list word w. A correctly spelled list word is never read as another one.
  const near = (t: string): Readings => {
    const known = cache.get(t); if (known) return known;
    const c = new Map<string, number>(); const st = sound(t), m = slips(t) || 0;
    if (m && !vocab.has(t)) for (const [v, sv, w] of V) {
      const lim = Math.min(3, Math.max(m, slips(v))); if (!slips(v) || Math.abs(v.length - t.length) > lim) continue;
      const d = Math.min(distance(t, v, lim), distance(st, sv, lim) + 0.5);
      if (d <= Math.max(1, Math.min(lim, Math.max(slips(v), m))) && d < (c.get(w) ?? Infinity)) c.set(w, d);
    }
    let best = Infinity; for (const d of c.values()) if (d < best) best = d;
    const readings = { words: c, best };
    if (cache.size > 500) cache.clear();
    cache.set(t, readings); return readings;
  };
  const cost = (t: string, w: string) => (t === w ? 0 : near(t).words.get(w) ?? Infinity);
  // Match typed words to a name's words, any order. Returns {cost, missing, extra}.
  const fit = (g: string[], ws: string[]) => {
    const left = ws.slice(); let sum = 0; const extra: string[] = [];
    for (const t of g) {
      let bi = -1, bc = Infinity;
      left.forEach((w, i) => { const c = cost(t, w); if (c < bc) { bc = c; bi = i; } });
      if (bi < 0) extra.push(t); else { sum += bc; left.splice(bi, 1); }
    }
    return { cost: sum, missing: left, extra };
  };
  const others = (g: string[]) => { // structures the guess names, allowing slips
    let best = Infinity, ids: string[] = [];
    for (const [k, own] of byKey) {
      const ws = k.split(' '); if (ws.length !== g.length) continue;
      const f = fit(g, ws); if (f.missing.length || f.extra.length || f.cost > best) continue;
      if (f.cost < best) { best = f.cost; ids = []; }
      ids.push(...own);
    }
    return { best, ids };
  };
  const PLACE = /^(superior|inferior|anterior|posterior|medial|lateral|middle|left|right|upper|lower|deep|superficial|internal|external|proximal|distal|common|great|greater|lesser|small|long|short|major|minor|\d+)$/;

  const SIZE = /^(major|minor|maximus|medius|minimus|magnus|longus|brevis|long|short|greater|lesser|great|small)$/;
  const WHERE = /^(superior|inferior|anterior|posterior|medial|lateral|middle|left|right|upper|lower|deep|superficial|internal|external|proximal|distal|common|medialis|lateralis|intermedius|superficialis|profundus|central|transverse|ascending|descending)$/;

  function decide(id: string, typed: string): Judgement {
    const A = E.get(id); if (!A) throw new Error('unknown structure ' + id);
    const { full, short } = parse(typed); if (!full.length) return { result: 'empty' };
    const right: Judgement = { result: 'right', matched: A.name };
    // Readings of the guess, most literal first. A side is dropped only if it isn't part of this answer.
    const reads = [full, short]; if (!A.sided) reads.push(drop(full), drop(short));
    const R = reads.filter((x, i) => reads.findIndex((y) => keyOf(y) === keyOf(x)) === i);
    const exactOf = (ws: string[]) => new Set([...(byKey.get(keyOf(ws)) || []), ...(ws.some((t) => /^\d+$/.test(t)) ? [] : byJoin.get(ws.join('')) || [])]);
    // Typed exactly as another structure's name: "ulnar notch of the radius" is not "radial notch of the ulna".
    const lit = words(typed), said = lit.length > 1 ? byLit.get(lit.join(' ')) || [] : [];
    if (said.includes(id)) return right;
    let exact = said;
    if (!exact.length) for (const ws of R) { const x = exactOf(ws); if (x.has(id)) return right; if (x.size) { exact = [...x]; break; } }
    const ga = R[R.length - 1], j = ga.join('');

    // What else could it be? An exact name of another structure is never a typo of this one.
    const listed = (ids: string[]): Judgement | undefined => { for (const w of ['broad', 'part', 'near'] as const) for (const x of ids) if (A.close.get(x) === w) return { result: 'close', why: w, hint: A.hint.get(x), matched: E.get(x)!.name }; };
    const alike = A.names.some((n) => { // ileum for ilium, abductor for adductor
      if (n.ws.length !== ga.length) return false;
      const l = n.ws.filter((w) => !ga.includes(w)), r = ga.filter((w) => !n.ws.includes(w));
      return l.length === 1 && r.length === 1 && slips(l[0]) && l[0].length < 12 && !PLACE.test(l[0]) && distance(l[0], r[0], 1) <= 1;
    });
    // Same name apart from the position word: superior for inferior.
    const swapped = (ws: string[]) => A.names.some((n) => { const l = n.ws.filter((w) => !ws.includes(w)), x = ws.filter((w) => !n.ws.includes(w));
      return n.ws.length > 1 && l.length === 1 && x.length === 1 && l[0] !== x[0] && PLACE.test(l[0]) && PLACE.test(x[0]) && !/\d/.test(l[0]); });
    // Every typed word is in the answer, just not all of it: "caudate" for the caudate lobe, "splenic vein" for a joined name.
    const inside = R.some((ws) => ws.some((t) => !PLACE.test(t)) && contains(A.names[0].ws, ws));
    if (exact.length) {
      const known = listed(exact); if (known) return known;
      const read = E.get(exact[0])!.name;
      if (inside) return { result: 'close', why: / and /.test(A.name) ? 'partial' : 'broad' };
      if (R.some(swapped)) return { result: 'close', why: 'near', matched: read };
      return alike ? { result: 'close', why: 'spelling' } : { result: 'wrong', matched: read };
    }

    // Typos: this structure wins ties.
    let mine = Infinity;
    let O: { best: number; ids: string[] } = { best: Infinity, ids: [] };
    for (const ws of R) {
      for (const n of A.names) { const f = fit(ws, n.ws); if (!f.missing.length && !f.extra.length && f.cost < mine) mine = f.cost; }
      const o = others(ws); if (o.best < O.best) O = o;
    }
    if (mine < Infinity && mine <= O.best) return right;
    // One letter off in one word of a longer name, and it names nothing else: "parietal bon", "white mater".
    if (O.best === Infinity && R.some((ws) => A.names.some((n) => {
      if (n.ws.length < 2) return false;
      const f = fit(ws, n.ws); if (f.missing.length !== 1 || f.extra.length !== 1) return false;
      const [a] = f.missing, [b] = f.extra;
      return !/\d/.test(a + b) && a.length > 2 && !(PLACE.test(a) && PLACE.test(b)) && distance(a, b, 1) <= 1;
    }))) return right;
    // Split or joined words with a slip: "sterno clydo mastoid"
    if (O.best === Infinity && j.length > 7 && !/\d/.test(j) && ga.some((t) => !vocab.has(t))) {
      for (const n of A.names) if (n.ws.length !== ga.length && n.j.length > 7 && distance(j, n.j, 2) <= (n.j.length > 11 ? 2 : 1)) return right;
    }
    if (O.best < Infinity) { const c = listed(O.ids); if (c) return c; if (mine < Infinity) return { result: 'close', why: 'spelling' }; }
    if (alike) return { result: 'close', why: 'spelling' };

    // The whole name plus where it belongs: "coracoid process of scapula".
    if (O.best === Infinity) {
      const home = new Set([...A.close].filter(([, w]) => w === 'broad').flatMap(([x]) => E.get(x)!.names.flatMap((n) => n.ws)));
      if (home.size && A.names.some((n) => { const f = fit(ga, n.ws); return !f.missing.length && f.extra.every((t) => home.has(t)); })) return right;
    }

    // Some of the words are right.
    let part: Judgement | null = null;
    for (const n of A.names) {
      const f = fit(ga, n.ws), hit = n.ws.length - f.missing.length; if (!hit) continue;
      if (!f.extra.length && ga.some((t) => !PLACE.test(t))) return { result: 'close', why: 'broad' };
      const kept = n.ws.filter((w) => !f.missing.includes(w));
      if (!f.missing.length || (kept.some((w) => !PLACE.test(w) && !GENERIC.has(w)) && O.best === Infinity)) part = { result: 'close', why: 'partial' };
    }
    if (part) return part;
    for (const [x] of A.close) for (const n of E.get(x)!.names) { // "tricuspid" when the answer is the mitral valve
      if (O.best === Infinity && !fit(ga, n.ws).extra.length && ga.some((t) => !PLACE.test(t) && !GENERIC.has(t))) return { result: 'close', why: 'near', hint: A.hint.get(x), matched: E.get(x)!.name };
    }
    if (O.best < Infinity) return { result: 'wrong', matched: E.get(O.ids[0])!.name };

    // Badly spelled but recognisable: say so, and let them try again.
    if (j.length > 4 && !/\d/.test(j) && ga.some((t) => !vocab.has(t))) for (const n of A.names) {
      const m = Math.floor(Math.max(n.j.length, j.length) * 0.4); if (n.j.length < 5 || n.j[0] !== j[0] && sound(n.j)[0] !== sound(j)[0]) continue;
      if (distance(sound(j), sound(n.j), m) <= m) return { result: 'close', why: 'spelling' };
    }
    return { result: 'wrong' };
  }
  // Only the position word or the number differs: superior for inferior, L3 for L4.
  const differs = (A: Entry, typed: string): Hint | undefined => {
    const { full, short } = parse(typed);
    for (const ws of [short, full]) for (const { ws: ns } of A.names) {
      const l = ns.filter((w) => !ws.includes(w)), x = ws.filter((w) => !ns.includes(w));
      if (!l.length || l.length !== x.length || (l.length === ns.length && !/\d/.test(l[0]))) continue;
      if ([...l, ...x].every((w) => /\d/.test(w))) return 'number';
      if (l.length > 1 || ns.length < 2) continue;
      if (SIZE.test(l[0]) && SIZE.test(x[0])) return 'size';
      if (WHERE.test(l[0]) && WHERE.test(x[0])) return 'position';
    }
  };
  const hintFor = (id: string, typed: string, why: NonNullable<Judgement['why']>, listed?: Hint): Hint => {
    if (why === 'near') return differs(E.get(id)!, typed) ?? (listed === 'group' ? 'cousin' : listed ?? 'like');
    return listed ?? (why === 'broad' ? 'unfinished' : why);
  };
  return (id, typed) => {
    const judged = decide(id, typed);
    return judged.why ? { ...judged, hint: hintFor(id, typed, judged.why, judged.hint) } : judged;
  };
}
// True if every typed word is in the main name and some of the name is missing.
function contains(name: string[], ws: string[]) {
  const l = name.slice();
  return ws.length < l.length && ws.every((t) => { const i = l.indexOf(t); if (i < 0) return false; l.splice(i, 1); return true; });
}
const GENERIC = new Set(['artery', 'vein', 'nerve', 'muscle', 'ligament', 'tendon', 'joint', 'gyrus', 'sulcus', 'lobe', 'nucleus', 'process', 'body', 'head', 'neck', 'part', 'segment', 'space', 'fossa', 'foramen', 'vertebra', 'rib', 'branch', 'horn', 'sinus', 'canal', 'cistern', 'fissure', 'tubercle', 'tuberosity', 'plexus', 'duct', 'node', 'wall', 'root', 'arch']);
