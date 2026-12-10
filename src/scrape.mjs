import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { p } from './lib/paths.mjs';
import { finalizeSessions, moscowToday } from './lib/finalize.mjs';

import * as karo from './chains/karo.mjs';
import * as moskino from './chains/moskino.mjs';
import * as pioner from './chains/pioner.mjs';
import * as mirage from './chains/mirage.mjs';
import * as luxor from './chains/luxor.mjs';
import * as pyatZvezd from './chains/pyat-zvezd.mjs';
import * as cinemastar from './chains/cinemastar.mjs';
import * as romanov from './chains/romanov.mjs';

const ADAPTERS = [karo, moskino, pioner, mirage, luxor, pyatZvezd, cinemastar, romanov];

const DAYS = Number(process.argv[2] ?? 4);
const OUT = p('dist/data.json');

// Предыдущий снимок: если сеть недоступна (например, с зарубежного раннера),
// её кинотеатры и сеансы сохраняются из прошлого сбора со статусом stale.
let prev = null;
try {
  if (existsSync(OUT)) prev = JSON.parse(readFileSync(OUT, 'utf8'));
} catch {
  prev = null;
}
const prevByChain = (chainId) => ({
  cinemas: (prev?.cinemas ?? []).filter((c) => c.chain === chainId),
  films: (prev?.films ?? []).filter((f) => f.chain === chainId),
  sessions: (prev?.sessions ?? []).filter((s) => s.chain === chainId),
});

function addDays(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const today = moscowToday();
const dates = Array.from({ length: DAYS }, (_, i) => addDays(today, i));

const log = (...a) => console.log(...a);
log(`Даты: ${dates.join(', ')}`);

const cinemas = [];
const films = [];
let sessions = [];
const sources = [];

for (const a of ADAPTERS) {
  const t0 = Date.now();
  log(`\n=== ${a.chain.name} ===`);
  try {
    const r = await a.scrape({ dates, log });
    if (!r.cinemas.length && !r.sessions.length) throw new Error('пустой ответ');
    cinemas.push(...r.cinemas);
    films.push(...r.films);
    sessions.push(...r.sessions);
    sources.push({
      chain: a.chain.id,
      name: a.chain.name,
      color: a.chain.color,
      site: a.chain.site,
      status: r.sessions.length ? 'ok' : r.cinemas.length ? 'partial' : 'failed',
      cinemas: r.cinemas.length,
      films: r.films.length,
      sessions: r.sessions.length,
      note: r.note ?? null,
      ms: Date.now() - t0,
    });
  } catch (e) {
    log(`  ОШИБКА: ${e.message}`);
    const old = prevByChain(a.chain.id);
    if (old.cinemas.length || old.sessions.length) {
      log(`  использую прошлый снимок: ${old.cinemas.length} кинотеатров, ${old.sessions.length} сеансов`);
      cinemas.push(...old.cinemas);
      films.push(...old.films);
      sessions.push(...old.sessions);
      sources.push({
        chain: a.chain.id,
        name: a.chain.name,
        color: a.chain.color,
        site: a.chain.site,
        status: 'stale',
        cinemas: old.cinemas.length,
        films: old.films.length,
        sessions: old.sessions.length,
        note: `сайт недоступен (${e.message}); данные прошлого сбора`,
        ms: Date.now() - t0,
      });
    } else {
      sources.push({
        chain: a.chain.id,
        name: a.chain.name,
        color: a.chain.color,
        site: a.chain.site,
        status: 'failed',
        cinemas: 0,
        films: 0,
        sessions: 0,
        note: e.message,
        ms: Date.now() - t0,
      });
    }
  }
}

// Единое окно дат для всех сетей (КАРО API отдаёт больше дней, чем нужно интерфейсу)
const dateSet = new Set(dates);
sessions = sessions.filter((s) => dateSet.has(s.date) && s.filmId);

finalizeSessions(sessions, films, cinemas);

const payload = {
  generatedAt: new Date().toISOString(),
  lastFullAt: new Date().toISOString(),
  today,
  dates,
  city: 'Москва',
  disclaimer:
    'Оценка пустоты зала — прогноз по открытым признакам сеанса (время, день недели, дата премьеры, формат, вместимость, цена). Кинотеатры не публикуют число проданных мест до начала оформления заказа, поэтому это не факт продаж.',
  sources,
  cinemas,
  films,
  sessions,
};

mkdirSync(p('dist'), { recursive: true });
writeFileSync(OUT, JSON.stringify(payload));

log('\n=== ИТОГ ===');
for (const s of sources) {
  log(`${s.name.padEnd(16)} ${s.status.padEnd(8)} кинотеатров=${String(s.cinemas).padStart(2)} фильмов=${String(s.films).padStart(3)} сеансов=${String(s.sessions).padStart(4)} ${s.note ?? ''}`);
}
log(`\nВсего: ${cinemas.length} кинотеатров, ${films.length} фильмов, ${sessions.length} сеансов`);
log(`Записано: ${OUT}`);
