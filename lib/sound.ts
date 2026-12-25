/**
 * The game's sounds, made in the browser with Web Audio. No audio files.
 *
 * On by default. The choice is a setting of this device, not player data, so stats, recovery and
 * sync ignore it. Components use `useSound()`, which also starts listening for the first tap.
 *
 * Nothing here can hold up or break the game: a sound that can't play is skipped.
 */
export const SOUND_KEY = 'radiordle_sound';

/** Hz, start (s), length (s), volume, wave, and for a glide the Hz it ends on. */
type Note = [hz: number, start: number, length: number, volume: number, wave: OscillatorType, endHz?: number];

export const SOUNDS = {
  tap: [[620, 0, 0.05, 0.12, 'triangle']],
  wrong: [[233, 0, 0.13, 0.32, 'sine'], [175, 0.09, 0.2, 0.32, 'sine']],
  close: [[392, 0, 0.12, 0.22, 'triangle'], [494, 0.1, 0.2, 0.22, 'triangle']],
  hint: [[480, 0, 0.08, 0.16, 'sine', 860]],
  correct: [523, 659, 784, 1047].map((hz, i): Note => [hz, i * 0.075, 0.34, 0.24, 'triangle']),
  lose: [[330, 0, 0.26, 0.22, 'triangle'], [262, 0.2, 0.42, 0.22, 'triangle']],
  results: [0, 1, 2, 3, 4].map((i): Note => [520 + i * 70, i * 0.07, 0.05, 0.1, 'triangle']),
} satisfies Record<string, Note[]>;

export type SoundName = keyof typeof SOUNDS;

const VOLUME = 0.5;
const SILENT = 0.0001; // an exponential fade can't reach 0
/** A sound that the browser held back this long no longer matches what is on screen. */
const TOO_LATE_MS = 300;
/** Then the audio hardware is released, so an open tab doesn't use battery or keep a laptop awake. */
const IDLE_MS = 10_000;

let context: AudioContext | undefined;
let output: GainNode | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

// ── The setting ──────────────────────────────────────────────────────────────

/** Kept in memory too, so mute works even when the browser won't save it. */
let soundOn: boolean | undefined;
const listeners = new Set<() => void>();

export function isSoundOn(): boolean {
  if (soundOn === undefined) {
    try {
      soundOn = localStorage.getItem(SOUND_KEY) !== 'off';
    } catch {
      soundOn = true;
    }
  }
  return soundOn;
}

function settingChanged() {
  // Also cuts off a sound that is still playing
  if (output) output.gain.value = isSoundOn() ? VOLUME : 0;
  listeners.forEach((listener) => listener());
}

export function toggleSound() {
  soundOn = !isSoundOn();
  try {
    localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off');
  } catch {
    // Storage is full or blocked: the choice lasts until the page closes
  }
  settingChanged();
  playSound('tap');
}

// ── Playing ──────────────────────────────────────────────────────────────────

/** Whether the player has tapped or pressed a key since the page opened. Until then, no sound. */
let touched = false;

/**
 * Gets the audio running. Browsers allow that only during a tap or key press, and iPhones pause it
 * whenever the player leaves the page, so every tap calls this again.
 */
async function wake(): Promise<AudioContext> {
  if (!context) {
    context = new AudioContext();
    output = context.createGain();
    output.gain.value = VOLUME;
    output.connect(context.destination);
  }
  const audio = context;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => audio.suspend().catch(() => {}), IDLE_MS);
  if (audio.state !== 'running') await audio.resume();
  return audio;
}

/** Plays a sound now, or not at all. */
export function playSound(name: SoundName) {
  if (!touched || !isSoundOn()) return;
  const asked = performance.now();
  wake()
    .then((audio) => {
      if (!isSoundOn() || performance.now() - asked > TOO_LATE_MS) return;
      SOUNDS[name].forEach((note) => playNote(audio, ...note));
    })
    .catch(() => {}); // no audio on this device, or it is blocked
}

function playNote(audio: AudioContext, ...[hz, start, length, volume, wave, endHz]: Note) {
  const from = audio.currentTime + start;
  const to = from + length;
  const tone = audio.createOscillator();
  tone.type = wave;
  tone.frequency.setValueAtTime(hz, from);
  if (endHz) tone.frequency.exponentialRampToValueAtTime(endHz, to);

  const fade = audio.createGain();
  fade.gain.setValueAtTime(SILENT, from);
  fade.gain.exponentialRampToValueAtTime(volume, from + 0.008);
  fade.gain.exponentialRampToValueAtTime(SILENT, to);

  tone.connect(fade).connect(output!);
  tone.start(from);
  tone.stop(to + 0.02);
}

// ── Listening to the page ────────────────────────────────────────────────────

/** The events browsers count as a tap or key press. A scroll isn't one. */
const TOUCH_EVENTS = ['mousedown', 'pointerup', 'keydown', 'click'];

function onTouch() {
  touched = true;
  if (isSoundOn()) wake().catch(() => {});
}

/** The choice was changed in another tab. */
function onStorage(event: StorageEvent) {
  if (event.key !== SOUND_KEY && event.key !== null) return;
  soundOn = undefined;
  settingChanged();
}

/** Calls `listener` when sound is turned on or off. Returns the function that stops it. */
export function subscribeToSound(listener: () => void): () => void {
  if (listeners.size === 0) {
    // Capture: runs before the page's own handlers, so the first tap can already make a sound
    TOUCH_EVENTS.forEach((type) => window.addEventListener(type, onTouch, true));
    window.addEventListener('storage', onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    TOUCH_EVENTS.forEach((type) => window.removeEventListener(type, onTouch, true));
    window.removeEventListener('storage', onStorage);
  };
}
