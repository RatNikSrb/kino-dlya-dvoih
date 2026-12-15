import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { p } from '../src/lib/paths.mjs';

const d = JSON.parse(readFileSync(p('dist/data.json'), 'utf8'));
const allFilms = [...d.films];
const dataDir = p('dist/data');
if (existsSync(dataDir)) {
  for (const f of readdirSync(dataDir)) {
    if (!f.endsWith('.json') || f === 'msk.json') continue;
    try { allFilms.push(...JSON.parse(readFileSync(`${dataDir}/${f}`, 'utf8')).films); } catch { /* битый шард пропускаем */ }
  }
}
const dir = p('.cache/posters');
mkdirSync(dir, { recursive: true });

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';
const key = (u) => createHash('sha1').update(u).digest('hex').slice(0, 16);

// Уже сжатые постеры не качаем заново (важно для CI, где кэш постеров не хранится)
const smallPath = p('.cache/posters-small.json');
const small = existsSync(smallPath) ? JSON.parse(readFileSync(smallPath, 'utf8')) : {};
const urls = [...new Set(allFilms.map((f) => f.poster).filter(Boolean))]
  .filter((u) => process.env.FORCE_POSTERS || !small[key(u)]);

let total = 0;
let ok = 0;
let fail = 0;
const queue = [...urls];

async function worker() {
  while (queue.length) {
    const u = queue.shift();
    const f = `${dir}/${key(u)}.jpg`;
    if (!existsSync(f)) {
      try {
        const res = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(String(res.status));
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 200) throw new Error('too small');
        writeFileSync(f, buf);
      } catch {
        fail++;
        continue;
      }
    }
    total += statSync(f).size;
    ok++;
  }
}

await Promise.all(Array.from({ length: 6 }, worker));
console.log(`ok=${ok} fail=${fail} total=${(total / 1024 / 1024).toFixed(2)} МБ`);
