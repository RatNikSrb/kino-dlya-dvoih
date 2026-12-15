// Быстрое обновление: только КАРО (открытый API, ~98% сеансов),
// остальные сети остаются из последнего полного сбора.
// Коды выхода: 2 — нужен полный сбор, 3 — КАРО недоступен, данные не тронуты.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { p } from './lib/paths.mjs';
import { finalizeSessions, moscowToday } from './lib/finalize.mjs';
import * as karo from './chains/karo.mjs';

const FILE = p('dist/data.json');
if (!existsSync(FILE)) {
  console.log('базовых данных нет — нужен полный сбор');
  process.exit(2);
}
const data = JSON.parse(readFileSync(FILE, 'utf8'));
if (!existsSync(p('dist/cities.json'))) {
  console.log('индекса городов нет — нужен полный сбор');
  process.exit(2);
}
const today = moscowToday();
if (data.today !== today || !data.dates?.includes(today)) {
  console.log('сменился день — нужен полный сбор');
  process.exit(2);
}

const t0 = Date.now();
let r;
try {
  r = await karo.scrape({ log: console.log });
} catch (e) {
  console.error(`КАРО недоступен: ${e.message} — оставляю прежние данные`);
  process.exit(3);
}
const dates = new Set(data.dates);
r.sessions = r.sessions.filter((s) => dates.has(s.date) && s.filmId);
if (!r.sessions.length) {
  console.error('КАРО не отдал сеансов — оставляю прежние данные');
  process.exit(3);
}

data.cinemas = [...data.cinemas.filter((c) => c.chain !== 'karo'), ...r.cinemas];
data.films = [...data.films.filter((f) => f.chain !== 'karo'), ...r.films];
const kept = data.sessions.filter((s) => s.chain !== 'karo');
finalizeSessions(r.sessions, r.films, r.cinemas);
data.sessions = [...kept, ...r.sessions].sort((a, b) => a.ts - b.ts);

const src = data.sources.find((s) => s.chain === 'karo');
if (src) {
  Object.assign(src, {
    status: 'ok',
    cinemas: r.cinemas.length,
    films: r.films.length,
    sessions: r.sessions.length,
    note: null,
    ms: Date.now() - t0,
  });
}
data.generatedAt = new Date().toISOString();

writeFileSync(FILE, JSON.stringify(data));
writeFileSync(p('dist/data/msk.json'), JSON.stringify(data));
const citiesPath = p('dist/cities.json');
if (existsSync(citiesPath)) {
  try {
    const cities = JSON.parse(readFileSync(citiesPath, 'utf8'));
    const m = cities.find((c) => c.slug === 'msk');
    if (m) Object.assign(m, { cinemas: data.cinemas.length, films: data.films.length, sessions: data.sessions.length, generatedAt: data.generatedAt, status: 'ok' });
    writeFileSync(citiesPath, JSON.stringify(cities));
  } catch { /* индекс обновится полным сбором */ }
}
console.log(`КАРО обновлён: ${r.cinemas.length} кинотеатров, ${r.films.length} фильмов, ${r.sessions.length} сеансов за ${((Date.now() - t0) / 1000).toFixed(1)} с`);
console.log(`Всего сеансов: ${data.sessions.length}`);