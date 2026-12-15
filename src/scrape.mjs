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
import * as afisha from './chains/afisha.mjs';
import * as dnr from './chains/dnr-local.mjs';

const ADAPTERS = [karo, moskino, pioner, mirage, luxor, pyatZvezd, cinemastar, romanov];

const DAYS = Number(process.argv[2] ?? 4);
const OUT = p('dist/data.json');
const DATA_DIR = p('dist/data');

const log = (...a) => console.log(...a);
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const norm = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/gi, ' ').trim();

// Предыдущий снимок: недоступные сети/города сохраняются со статусом stale.
const prev = readJson(OUT);
const prevCities = readJson(p('dist/cities.json')) ?? [];
const prevShard = (slug) => readJson(p(`dist/data/${slug}.json`));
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
log(`Даты: ${dates.join(', ')}`);

/* ---------- Москва: сети с открытыми API (координаты, метро, атрибуты залов) ---------- */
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
      chain: a.chain.id, name: a.chain.name, color: a.chain.color, site: a.chain.site,
      status: r.sessions.length ? 'ok' : r.cinemas.length ? 'partial' : 'failed',
      cinemas: r.cinemas.length, films: r.films.length, sessions: r.sessions.length,
      note: r.note ?? null, ms: Date.now() - t0,
    });
  } catch (e) {
    log(`  ОШИБКА: ${e.message}`);
    const old = prevByChain(a.chain.id);
    if (old.cinemas.length || old.sessions.length) {
      log(`  использую прошлый снимок: ${old.cinemas.length} кинотеатров, ${old.sessions.length} сеансов`);
      cinemas.push(...old.cinemas); films.push(...old.films); sessions.push(...old.sessions);
      sources.push({
        chain: a.chain.id, name: a.chain.name, color: a.chain.color, site: a.chain.site, status: 'stale',
        cinemas: old.cinemas.length, films: old.films.length, sessions: old.sessions.length,
        note: `сайт недоступен (${e.message}); данные прошлого сбора`, ms: Date.now() - t0,
      });
    } else {
      sources.push({
        chain: a.chain.id, name: a.chain.name, color: a.chain.color, site: a.chain.site, status: 'failed',
        cinemas: 0, films: 0, sessions: 0, note: e.message, ms: Date.now() - t0,
      });
    }
  }
}

const dateSet = new Set(dates);
sessions = sessions.filter((s) => dateSet.has(s.date) && s.filmId);
finalizeSessions(sessions, films, cinemas);

const msk = {
  generatedAt: new Date().toISOString(),
  lastFullAt: new Date().toISOString(),
  today, dates, city: 'Москва',
  disclaimer:
    'Оценка пустоты зала — прогноз по открытым признакам сеанса (время, день недели, дата премьеры, формат, вместимость, цена). Кинотеатры не публикуют число проданных мест до начала оформления заказа, поэтому это не факт продаж.',
  sources, cinemas, films, sessions,
};

// Премьерные даты и длительности федеральных релизов берём из московских сетей
// и переносим на регионы: прокат один и тот же по всей стране.
const enrich = new Map();
for (const f of msk.films) {
  const k = norm(f.title);
  if (!enrich.has(k)) enrich.set(k, f);
}
const applyEnrich = (f) => {
  const src = enrich.get(norm(f.title));
  if (!src) return f;
  f.releaseDate = f.releaseDate ?? src.releaseDate;
  f.duration = f.duration ?? src.duration;
  f.year = f.year ?? src.year;
  f.director = f.director ?? src.director;
  f.sticker = f.sticker ?? src.sticker;
  f.isArtfilm = f.isArtfilm || src.isArtfilm;
  f.isPushkin = f.isPushkin || src.isPushkin;
  f.age = f.age ?? src.age;
  return f;
};

/* ---------- пул запросов с ограничением частоты ---------- */
function pool(items, worker, { concurrency = 5, gapMs = 130 } = {}) {
  let i = 0;
  let last = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      const wait = last + gapMs - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
      await worker(item);
    }
  });
  return Promise.all(runners);
}

/* ---------- все города: федеральная афиша + местные агрегаторы ---------- */
const geoPath = p('.cache/afisha-geo.json');
const geoObj = readJson(geoPath) ?? {};
const geo = new Map(Object.entries(geoObj));

let cityList = [];
let afishaUp = true;
try {
  cityList = await afisha.listCities();
} catch (e) {
  log(`список городов недоступен (${e.message}) — пробую ещё раз`);
  await new Promise((r) => setTimeout(r, 3000));
  try {
    cityList = await afisha.listCities();
  } catch (e2) {
    // Афиша блокирует IP: 150 городов всё равно ответят пустотой и сожгут 18 минут.
    afishaUp = false;
    log(`Афиша недоступна (${e2.message}) — ротация пропущена, города на прошлых снимках`);
    cityList = prevCities.map((c) => ({ slug: c.slug, name: c.name }));
  }
}
for (const c of dnr.EXTRA_CITIES) if (!cityList.some((x) => x.slug === c.slug)) cityList.push(c);
// Футер Афиши иногда теряет город: индекс не должен худеть из-за этого.
for (const c of prevCities) if (!cityList.some((x) => x.slug === c.slug)) cityList.push({ slug: c.slug, name: c.name });
log(`\n=== Афиша.ру: ${cityList.length} городов ===`);

const buckets = new Map(cityList.map((c) => [c.slug, { name: c.name, cinemas: [], sessions: [], stale: null }]));
const afFilms = new Map();

// Афиша притормаживает массовые обходы, поэтому за один прогон берём ротацию
// городов: сначала пустые/отсутствующие, затем самые старые. Остальные города
// живут на прошлом шарде, пока не дойдёт их очередь.
const LIMIT = Number(process.env.AFISHA_LIMIT ?? 150);
const ageH = (d) => (Date.now() - Date.parse(d?.generatedAt ?? 0)) / 3600000;
// Луганск и города ДНР/Запорожья с пустым шардом идут сразу после столиц,
// а не в общей очереди пустых: им нужен свежий IP runner'а.
const BOOST_EMPTY = new Set(['lugansk', 'donetsk', ...dnr.EXTRA_CITIES.map((c) => c.slug)]);
const priority = (slug) => {
  if (slug === 'spb' || slug === 'msk') return -2;
  const old = prevShard(slug);
  if (!old) return -1;
  if (!old.cinemas.length && !old.sessions.length) {
    // Города, которых у Афиши нет (404), не должны занимать ротацию каждый прогон.
    if (old.sources.some((s) => /404/.test(s.note ?? ''))) return 24 + ageH(old);
    if (BOOST_EMPTY.has(slug)) return -1;
    // После трёх пустых попыток город уступает очередь городам с данными.
    return (old.emptyTries ?? 0) < 3 ? 0 : 2 + ageH(old);
  }
  return ageH(old);
};
const subset = afishaUp
  ? cityList.sort((a, b) => priority(a.slug) - priority(b.slug)).slice(0, LIMIT)
  : [];
const subsetSlugs = new Set(subset.map((c) => c.slug));
for (const c of cityList) {
  if (c.slug === 'msk' || subsetSlugs.has(c.slug)) continue;
  const old = prevShard(c.slug);
  if (old) buckets.get(c.slug).reuse = old;
}
log(`ротация городов: ${subset.length} из ${cityList.length} (лимит ${LIMIT})`);
const tA = Date.now();
let done = 0;
await pool(subset, async (city) => {
  const b = buckets.get(city.slug);
  try {
    const r = await afisha.scrapeCity({ slug: city.slug, today, geo, parallel: city.slug === 'msk' ? 1 : 4 });
    for (const f of r.films) if (!afFilms.has(f.id)) afFilms.set(f.id, applyEnrich(f));
    for (const c of r.cinemas) {
      const target = buckets.get(c.citySlug) ?? b;
      if (!target.cinemas.some((x) => x.id === c.id)) target.cinemas.push(c);
    }
    for (const s of r.sessions) {
      const target = buckets.get(s.citySlug) ?? b;
      if (!target.sessions.some((x) => x.id === s.id)) target.sessions.push(s);
    }
  } catch (e) {
    b.stale = e.message;
  }
  if (++done % 25 === 0) log(`  городов обработано: ${done}/${subset.length}`);
}, { concurrency: 3, gapMs: 250 });
log(`Афиша.ру: ${((Date.now() - tA) / 1000).toFixed(0)} с, фильмов ${afFilms.size}`);

// Макеевка/Горловка/Мелитополь: карточки кинотеатров без онлайн-расписания.
for (const city of dnr.EXTRA_CITIES) {
  const b = buckets.get(city.slug);
  if (!b) continue;
  for (const c of dnr.buildCity(city.slug).cinemas) {
    if (!b.cinemas.some((x) => x.id === c.id || norm(x.name) === norm(c.name))) b.cinemas.push(c);
  }
}
log(`Местные кинотеатры (ДНР/Запорожье): ${dnr.EXTRA_CITIES.length} города`);

/* ---------- координаты новых кинотеатров (кэш навсегда) ---------- */
const needGeo = [];
for (const b of buckets.values()) for (const c of b.cinemas) if (c.needsGeo) needGeo.push(c);
log(`координаты: ${needGeo.length} кинотеатров без кэша`);
await pool(needGeo, async (c) => {
  try {
    const g = await afisha.fetchGeo(c.geoUrl);
    if (g) {
      c.lat = g.lat; c.lng = g.lng; c.phone = g.phone;
      geoObj[c.id] = g;
    }
  } catch { /* координаты не критичны: карта пропустит точку */ }
  delete c.needsGeo; delete c.geoUrl;
}, { concurrency: 8, gapMs: 80 });
writeFileSync(geoPath, JSON.stringify(geoObj));
for (const b of buckets.values()) for (const c of b.cinemas) { delete c.needsGeo; delete c.geoUrl; }

/* ---------- Москва: добавляем кинотеатры, которых нет в сетях ---------- */
const mskNames = new Set(msk.cinemas.map((c) => norm(c.name)));
const mskBucket = buckets.get('msk');
if (mskBucket) {
  let extraCins = mskBucket.cinemas.filter((c) => !mskNames.has(norm(c.name)));
  const extraIds = new Set(extraCins.map((c) => c.id));
  let extraSes = mskBucket.sessions.filter((s) => extraIds.has(s.cinemaId));
  let extraFilms = [...afFilms.values()].filter((f) => extraSes.some((s) => s.filmId === f.id));
  let staleNote = null;
  // Афиша недоступна — независимые кинотеатры берём из прошлого московского
  // снимка, иначе Москва теряет половину кинотеатров на время блокировки.
  if (!extraCins.length) {
    const prev = prevShard('msk');
    const afC = (prev?.cinemas ?? []).filter((c) => c.chain === 'afisha' && !mskNames.has(norm(c.name)));
    if (afC.length) {
      const ids = new Set(afC.map((c) => c.id));
      extraCins = afC;
      extraSes = (prev.sessions ?? []).filter((s) => ids.has(s.cinemaId));
      const fids = new Set(extraSes.map((s) => s.filmId));
      extraFilms = (prev.films ?? []).filter((f) => fids.has(f.id));
      staleNote = 'Афиша недоступна в этом прогоне: кинотеатры вне сетей — из прошлого сбора';
    }
  }
  const addSes = extraSes;
  finalizeSessions(addSes, extraFilms, extraCins);
  msk.cinemas.push(...extraCins);
  msk.films.push(...extraFilms);
  msk.sessions.push(...addSes);
  msk.sessions.sort((a, b) => a.ts - b.ts);
  msk.sources.push({
    chain: 'afisha', name: afisha.chain.name, color: afisha.chain.color, site: afisha.chain.site,
    status: staleNote ? 'stale' : addSes.length ? 'ok' : 'partial',
    cinemas: extraCins.length, films: extraFilms.length, sessions: addSes.length,
    note: staleNote ?? 'кинотеатры вне открытых API сетей', ms: 0,
  });
  mskBucket.cinemas = []; mskBucket.sessions = [];
}

/* ---------- шарды по городам + индекс ---------- */
const CAPITALS = ['msk', 'spb'];
const MAJORS = ['novosibirsk', 'ekaterinburg', 'kazan', 'nnovgorod', 'chelyabinsk', 'samara', 'omsk', 'rostov', 'ufa', 'krasnoyarsk', 'perm', 'voronezh', 'volgograd', 'krasnodar', 'saratov', 'tyumen', 'tolyatti', 'izhevsk', 'barnaul', 'irkutsk', 'habarovsk', 'yaroslavl', 'vladivostok', 'makhachkala', 'tomsk', 'orenburg', 'kemerovo', 'novokuznetsk', 'ryazan', 'astrakhan', 'penza', 'lipetsk', 'kirov', 'cheboksary', 'tula', 'kaliningrad', 'kursk', 'stavropol', 'sochi', 'vladimir', 'smolensk', 'belgorod', 'kaluga', 'tver', 'bryansk', 'ivanovo', 'kostroma', 'velikij-novgorod', 'pskov', 'petrozavodsk', 'murmansk', 'arkhangelsk', 'vologda', 'cherepovets', 'surgut', 'nizhnevartovsk', 'novy-urengoj', 'noyabrsk', 'komsomolsk-na-amure', 'blagoveshensk', 'chita', 'ulan-ude', 'abakan', 'kyzyl', 'gorno-altajsk', 'yakutsk', 'petropavlovsk-kamchatskij', 'yuzhno-sakhalinsk', 'magadan', 'anadyr', 'birobidjan', 'nalchik', 'vladikavkaz', 'groznij', 'maykop', 'elista', 'astrakhan'];
const NEW_REGIONS = ['donetsk', 'lugansk', 'mariupol', 'makeevka', 'gorlovka', 'melitopol', 'enakievo', 'harcyzsk', 'shahtersk', 'torez', 'snezhnoe', 'zugres', 'kirovskoe', 'amvrosievka', 'volodarskoe', 'starobeshevo', 'uglegorsk', 'sedovo', 'novoazovsk', 'mangush', 'sartana', 'urzuf', 'pelageevka', 'sadovoe', 'starchenkovo', 'berdyansk', 'energodar', 'zaporozhye', 'herson', 'kherson', 'genichesk', 'skadovsk', 'kakhovka', 'novaya-kakhovka', 'debaltsevo', 'yasynovataya', 'dokuchaevsk', 'ilovajsk', 'krasnyj-luch', 'alchevsk', 'stahanov', 'bryanka', 'pervomajsk', 'rovnoe', 'snezhnoe'];
const CRIMEA = ['sevastopol', 'simferopol', 'kerch', 'evpatoriya', 'yalta', 'alupka', 'djankoj', 'feodosiya', 'bakhchisaraj', 'saki', 'armyansk', 'krasnoperekopsk', 'belogorsk', 'sudak', 'alushta', 'scholkino', 'gvardeyskoe', 'oktyabrskoe', 'pervomajskoe', 'lenino', 'sovetskij', 'nizhnegorskij', 'krasnogvardeyskoe', 'razdolnoe', 'cherno more'];
const groupOf = (slug) =>
  CAPITALS.includes(slug) ? 'capital' :
  NEW_REGIONS.includes(slug) ? 'new' :
  CRIMEA.includes(slug) ? 'crimea' :
  MAJORS.includes(slug) ? 'major' : 'other';

mkdirSync(DATA_DIR, { recursive: true });
const index = [];
const writeShard = (slug, payload) => {
  writeFileSync(p(`dist/data/${slug}.json`), JSON.stringify(payload));
  const withGeo = payload.cinemas.filter((c) => c.lat != null && c.lng != null);
  const lat = withGeo.length ? withGeo.reduce((a, c) => a + c.lat, 0) / withGeo.length : null;
  const lng = withGeo.length ? withGeo.reduce((a, c) => a + c.lng, 0) / withGeo.length : null;
  index.push({
    slug, name: payload.city, group: groupOf(slug),
    cinemas: payload.cinemas.length, films: payload.films.length, sessions: payload.sessions.length,
    lat, lng, generatedAt: payload.generatedAt,
    status: payload.sources.some((s) => s.status === 'ok') ? 'ok' : payload.sources.some((s) => s.status === 'stale') ? 'stale' : 'failed',
  });
};

for (const city of cityList) {
  const b = buckets.get(city.slug);
  if (city.slug === 'msk') continue;
  if (b.reuse) { writeShard(city.slug, b.reuse); continue; }
  if (!b.cinemas.length && !b.sessions.length) {
    const old = prevShard(city.slug);
    if (old && (old.cinemas.length || old.sessions.length)) {
      old.sources = old.sources.map((s) => ({ ...s, status: 'stale', note: `пустой ответ Афиши (${b.stale ?? 'сеансов сегодня нет'}); данные прошлого сбора` }));
      writeShard(city.slug, old);
      continue;
    }
  }
  const cineIds = new Set(b.cinemas.map((c) => c.id));
  const ses = b.sessions.filter((s) => cineIds.has(s.cinemaId));
  const filmIds = new Set(ses.map((s) => s.filmId));
  const fls = [...afFilms.values()].filter((f) => filmIds.has(f.id));
  finalizeSessions(ses, fls, b.cinemas);
  const srcs = [];
  const afSes = ses.filter((s) => s.chain === 'afisha');
  if (b.cinemas.some((c) => c.chain === 'afisha') || afSes.length || b.stale) {
    srcs.push({
      chain: 'afisha', name: afisha.chain.name, color: afisha.chain.color, site: afisha.chain.site,
      status: b.stale ? 'stale' : afSes.length ? 'ok' : 'partial',
      cinemas: b.cinemas.filter((c) => c.chain === 'afisha').length,
      films: fls.filter((f) => f.chain === 'afisha').length, sessions: afSes.length,
      note: b.stale ? `сайт недоступен (${b.stale}); данные прошлого сбора` : null, ms: 0,
    });
  }
  if (b.cinemas.some((c) => c.chain === 'dnr')) {
    srcs.push({
      chain: 'dnr', name: dnr.chain.name, color: dnr.chain.color, site: 'https://vk.com',
      status: 'partial',
      cinemas: b.cinemas.filter((c) => c.chain === 'dnr').length,
      films: 0, sessions: 0,
      note: 'онлайн-расписания нет: сеансы публикуются в соцсетях кинотеатра', ms: 0,
    });
  }
  writeShard(city.slug, {
    generatedAt: new Date().toISOString(),
    lastFullAt: new Date().toISOString(),
    emptyTries: !b.cinemas.length && !b.sessions.length ? (prevShard(city.slug)?.emptyTries ?? 0) + 1 : 0,
    today, dates: [today], city: city.name,
    disclaimer: msk.disclaimer,
    sources: srcs, cinemas: b.cinemas, films: fls, sessions: ses,
  });
}

writeShard('msk', msk);
writeFileSync(OUT, JSON.stringify(msk));

const order = { capital: 0, major: 1, new: 2, crimea: 3, other: 4 };
index.sort((a, b) => order[a.group] - order[b.group] || b.sessions - a.sessions || a.name.localeCompare(b.name, 'ru'));
writeFileSync(p('dist/cities.json'), JSON.stringify(index));

log('\n=== ИТОГ ===');
for (const s of msk.sources) {
  log(`${s.name.padEnd(16)} ${s.status.padEnd(8)} кинотеатров=${String(s.cinemas).padStart(3)} фильмов=${String(s.films).padStart(3)} сеансов=${String(s.sessions).padStart(5)} ${s.note ?? ''}`);
}
const totalSes = index.reduce((a, c) => a + c.sessions, 0);
const totalCin = index.reduce((a, c) => a + c.cinemas, 0);
log(`\nГородов: ${index.length}, кинотеатров: ${totalCin}, сеансов: ${totalSes}`);
log(`Москва: ${msk.cinemas.length} кинотеатров, ${msk.sessions.length} сеансов`);
log(`Записано: ${OUT}, dist/cities.json, dist/data/*.json`);
