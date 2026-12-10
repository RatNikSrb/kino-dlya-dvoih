import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { p } from './paths.mjs';

const CACHE_FILE = p('.cache/geocode.json');
const cache = existsSync(CACHE_FILE) ? JSON.parse(readFileSync(CACHE_FILE, 'utf8')) : {};
let lastCall = 0;

function save() {
  mkdirSync(dirname(CACHE_FILE), { recursive: true });
  writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 1));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Геокодирование через OSM Nominatim. Не чаще 1 запроса в секунду. */
export async function geocode(query) {
  if (cache[query]) return cache[query];

  const wait = 1100 - (Date.now() - lastCall);
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();

  const url =
    'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ru&q=' +
    encodeURIComponent(query);

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'KinoDlyaDvoih/1.0 (personal non-commercial project)' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.status === 429 || res.status === 403) {
        await sleep(2500 * (attempt + 1));
        continue;
      }
      const arr = await res.json();
      const hit = arr[0];
      const result = hit
        ? { lat: Number(hit.lat), lng: Number(hit.lon), displayName: hit.display_name, source: 'osm' }
        : null;
      cache[query] = result;
      save();
      return result;
    } catch {
      await sleep(1500 * (attempt + 1));
    }
  }
  return null;
}
