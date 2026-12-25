import { createInterface, type Interface } from 'node:readline';
import { parseArgs } from 'node:util';
import { PuzzleFileError } from './loadPuzzles';
import { getDatabaseSettings, isLocal, type DatabaseSettings } from './settings';

/** Reads `--live`, the options that take a value, and at most one plain word such as W01. */
export function readArguments(valueOptions: string[] = []): { live: boolean; which?: string; values: Record<string, string | undefined> } {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { live: { type: 'boolean', default: false }, ...Object.fromEntries(valueOptions.map((name) => [name, { type: 'string' as const }])) },
    });
    if (positionals.length > 1) throw new Error(`Too much to do at once: ${positionals.join(' ')}. Give one week, one case or all.`);
    const { live, ...rest } = values;
    return { live: live === true, which: positionals[0], values: rest as Record<string, string | undefined> };
  } catch (error) {
    throw new PuzzleFileError((error as Error).message);
  }
}

let input: Interface | undefined;
let answers: AsyncIterator<string> | undefined;

/** Asks for a word. No answer at all, as when nobody is there, counts as an empty one. */
async function ask(question: string): Promise<string> {
  input ??= createInterface({ input: process.stdin });
  answers ??= input[Symbol.asyncIterator]();
  process.stdout.write(`${question} `);
  const { value, done } = await answers.next();
  return done ? '' : String(value).trim();
}

export const confirm = async (question: string) => ['y', 'yes'].includes((await ask(`${question} (yes/no)`)).toLowerCase());

/** Stops unless the person types exactly `word`. */
export async function requireWord(warning: string, word: string) {
  if ((await ask(`${warning} Type ${word} to go on:`)) !== word) throw new PuzzleFileError('Stopped. Nothing was changed.');
}

/** Says which database it will use, before anything else happens. The live one needs a typed "live". */
export async function openDatabase(live: boolean): Promise<DatabaseSettings> {
  const settings = getDatabaseSettings(live);
  console.log(`Database: ${settings.url} (${isLocal(settings.url) ? 'on this computer' : 'LIVE'})`);
  if (live) await requireWord('This is the database the live site uses.', 'live');
  return settings;
}

/** Runs a command. Mistakes that a person can correct are shown without technical details. */
export async function run(command: () => Promise<void>) {
  try {
    await command();
  } catch (error) {
    console.error(error instanceof PuzzleFileError ? error.message : error);
    process.exitCode = 1;
  } finally {
    input?.close();
  }
}
