import fs from 'node:fs';
import { parseEnv } from 'node:util';
import { PuzzleFileError } from './loadPuzzles';

export interface DatabaseSettings {
  url: string;
  serviceKey: string;
}

export interface StorageSettings {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Set only for a storage server on this computer. Otherwise the site's own image address is used. */
  imageBase?: string;
}

/** Whether an address is on this computer. */
export function isLocal(address: string): boolean {
  const { hostname } = new URL(address);
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

function readSettings(file: string, names: string[]): Record<string, string> {
  const settings = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
  const missing = names.filter((name) => !settings[name]);
  // Names only. A value must never be printed.
  if (missing.length > 0) throw new PuzzleFileError(`${file} needs ${missing.join(', ')}. See plan §5.3.`);
  return settings as Record<string, string>;
}

const fileFor = (live: boolean) => (live ? '.env.featured.live' : '.env.featured.local');

function checkAddress(file: string, name: string, address: string) {
  if (!URL.canParse(address)) throw new PuzzleFileError(`${name} in ${file} isn't a web address.`);
}

/** Without --live only a database on this computer is accepted, so a mix-up can't reach the live one. */
export function getDatabaseSettings(live: boolean): DatabaseSettings {
  const file = fileFor(live);
  const settings = readSettings(file, ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);
  checkAddress(file, 'SUPABASE_URL', settings.SUPABASE_URL);
  if (!live && !isLocal(settings.SUPABASE_URL)) {
    throw new PuzzleFileError(`SUPABASE_URL in ${file} isn't on this computer. For the live database, use .env.featured.live and --live.`);
  }
  return { url: settings.SUPABASE_URL, serviceKey: settings.SUPABASE_SERVICE_ROLE_KEY };
}

/**
 * The image storage. A local and the live database normally share the images in Cloudflare R2.
 * R2_ENDPOINT and IMAGE_BASE replace it with a storage server on this computer, for tests.
 */
export function getStorageSettings(live: boolean): StorageSettings {
  const file = fileFor(live);
  const settings = readSettings(file, ['R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']);
  const keys = { bucket: settings.R2_BUCKET, accessKeyId: settings.R2_ACCESS_KEY_ID, secretAccessKey: settings.R2_SECRET_ACCESS_KEY };

  const { R2_ENDPOINT: endpoint, IMAGE_BASE: imageBase } = settings;
  if (endpoint || imageBase) {
    // Both or neither: a check against another place than the upload would prove nothing.
    if (live || !endpoint || !imageBase) throw new PuzzleFileError(`R2_ENDPOINT and IMAGE_BASE in ${file} are only for a local test, and only together.`);
    checkAddress(file, 'R2_ENDPOINT', endpoint);
    checkAddress(file, 'IMAGE_BASE', imageBase);
    if (!isLocal(endpoint) || !isLocal(imageBase)) throw new PuzzleFileError(`R2_ENDPOINT and IMAGE_BASE in ${file} must be on this computer.`);
    return { ...keys, endpoint, imageBase };
  }
  const { R2_ACCOUNT_ID: account } = readSettings(file, ['R2_ACCOUNT_ID']);
  return { ...keys, endpoint: `https://${account}.r2.cloudflarestorage.com` };
}
