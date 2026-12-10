import { fetchText, stripTags, decodeEntities } from '../lib/http.mjs';
import { geocode } from '../lib/geocode.mjs';

const SITE = 'https://pioner-cinema.ru';

export const chain = {
  id: 'pioner',
  name: 'Пионер',
  site: SITE,
  color: '#c9a227',
};

function parseSessions(html, date) {
  const out = [];
  const blocks = html.split(/<div class="sessions-items__movie movie">/).slice(1);
  for (const b of blocks) {
    const title = b.match(/class="movie__title">([^<]+)</)?.[1];
    const filmUrl = b.match(/href="(https:\/\/pioner-cinema\.ru\/film\/[^"]+)"/)?.[1];
    const meta = stripTags(b.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? '');
    const year = meta.match(/\b(19|20)\d{2}\b/)?.[0] ?? null;
    const genres = meta
      .replace(/\b(19|20)\d{2}\b/, '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const m of b.matchAll(/data-seance-id="(\d+)">([^<]+)</g)) {
      out.push({
        sourceId: m[1],
        time: m[2].trim(),
        date,
        filmTitle: decodeEntities(title ?? ''),
        filmUrl: filmUrl ?? null,
        genres,
        year: year ? Number(year) : null,
      });
    }
  }
  return out;
}

export async function scrape({ dates = [], log = console.log } = {}) {
  const geo =
    (await geocode('кинотеатр Пионер Москва')) ??
    (await geocode('Пионер, Кутузовский проспект 21, Москва'));
  if (!geo) throw new Error('не удалось геокодировать кинотеатр Пионер');

  const cinema = {
    id: 'pioner-1',
    chain: chain.id,
    name: 'Кинотеатр Пионер',
    address: 'Москва, Кутузовский проспект, 21',
    lat: geo.lat,
    lng: geo.lng,
    metro: [{ name: 'Кутузовская', color: '#0078be' }, { name: 'Студенческая', color: '#0078be' }],
    halls: [],
    formats: [],
    phone: null,
    url: `${SITE}/afisha/`,
    discounts: { pushkin: true, school: true, student: true, child: true, pensioner: true },
    advantages: [],
  };

  const raw = [];
  for (const date of dates) {
    try {
      const html = await fetchText(`${SITE}/ajax/main_page_other_days/?date=${date}`);
      const s = parseSessions(html, date);
      raw.push(...s);
      log(`  Пионер ${date}: ${s.length} сеансов`);
    } catch (e) {
      log(`  Пионер ${date}: ошибка ${e.message}`);
    }
  }

  const films = [];
  const filmKey = new Map();
  const sessions = [];

  for (const s of raw) {
    const key = s.filmUrl ?? s.filmTitle;
    if (!filmKey.has(key)) {
      const id = `pioner-f-${filmKey.size + 1}`;
      filmKey.set(key, id);
      films.push({
        id,
        chain: chain.id,
        title: s.filmTitle,
        poster: null,
        age: null,
        duration: null,
        year: s.year,
        genres: s.genres,
        releaseDate: null,
        isPushkin: false,
        isArtfilm: /theatrehd|опера|балет|спектакл/i.test(s.filmTitle),
        url: s.filmUrl,
      });
    }
    sessions.push({
      id: `pioner-s-${s.sourceId}`,
      chain: chain.id,
      sourceId: s.sourceId,
      cinemaId: cinema.id,
      filmId: filmKey.get(key),
      date: s.date,
      time: s.time,
      price: null,
      format: /субтитрами|original/i.test(s.filmTitle) ? 'Субтитры' : null,
      hall: null,
      hallSeats: null,
      attributes: [],
      buyUrl: s.filmUrl ?? `${SITE}/afisha/`,
    });
  }

  return { chain, cinemas: [cinema], films, sessions };
}
