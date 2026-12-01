import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Every response is cached on disk (scripts/ingest/.cache, git-ignored), so
 * re-running ingest is free and offline. Use `--refresh` or delete the folder
 * to re-fetch.
 */
const cacheDir = () => process.env.VALORA_INGEST_CACHE ?? resolve(process.cwd(), 'scripts/ingest/.cache');
const minGapMs = () => Number(process.env.VALORA_INGEST_GAP_MS ?? 250);
const MAX_ATTEMPTS = 4;

// Wikimedia asks API clients to identify themselves. Set VALORA_CONTACT to an
// email or URL where you can be reached.
const USER_AGENT = `ValoraIngest/0.1 (${process.env.VALORA_CONTACT ?? 'https://github.com/Yash-11111/Valora'})`;

let lastRequestAt = 0;
let refresh = false;

export function setRefresh(value: boolean): void {
  refresh = value;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function getText(url: string, accept = '*/*'): Promise<string> {
  const key = createHash('sha1').update(url).digest('hex');
  const file = resolve(cacheDir(), `${key}.txt`);
  if (!refresh && existsSync(file)) return readFileSync(file, 'utf8');

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const wait = lastRequestAt + minGapMs() - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();

    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: accept } });
    if (response.ok) {
      const body = await response.text();
      mkdirSync(cacheDir(), { recursive: true });
      writeFileSync(file, body, 'utf8');
      return body;
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === MAX_ATTEMPTS) {
      throw new Error(`HTTP ${response.status} for ${url}`);
    }
    const retryAfter = Number(response.headers.get('retry-after'));
    await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
  }
  throw new Error(`Unreachable: ${url}`);
}

export async function getJson<T>(url: string): Promise<T> {
  return JSON.parse(await getText(url, 'application/json')) as T;
}
