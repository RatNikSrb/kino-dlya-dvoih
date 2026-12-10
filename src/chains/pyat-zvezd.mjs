import { fetchText, stripTags, decodeEntities } from '../lib/http.mjs';
import { geocode } from '../lib/geocode.mjs';

const SITE = 'https://5zvezd.ru';

export const chain = {
  id: 'pyat-zvezd',
  name: 'Пять Звёзд',
  site: SITE,
  color: '#2e9e6b',
};

const COUNTRIES = new Set([
  'США', 'Россия', 'Франция', 'Великобритания', 'Германия', 'Япония', 'Корея', 'Китай',
  'Италия', 'Испания', 'Канада', 'Австралия', 'Швеция', 'Дания', 'Норвегия', 'Индия',
  'Бельгия', 'Нидерланды', 'Польша', 'Чехия', 'Ирландия', 'Новая Зеландия', 'Мексика',
]);

const VENUES = [
  { slug: 'paveletskaya', name: 'Пять Звёзд на Павелецкой', query: 'Пять Звёзд Павелецкая, Москва' },
  { slug: 'novokuznetskaya', name: 'Пять Звёзд на Новокузнецкой', query: 'Пять Звёзд Новокузнецкая, Москва' },
  { slug: 'smolenskaya', name: 'Пять Звёзд на Смоленской', query: 'Пять Звёзд Смоленская, Москва' },
];

export async function scrape({ dates = [], log = console.log } = {}) {
  const cinemas = [];
  const cinemaByUuid = new Map();
  const films = [];
  const filmKey = new Map();
  const sessions = [];

  for (const v of VENUES) {
    const geo = await geocode(v.query);
    const id = `pyat-zvezd-${v.slug}`;
    cinemas.push({
      id,
      chain: chain.id,
      name: v.name,
      address: 'Москва',
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      metro: [],
      halls: [],
      formats: [],
      phone: null,
      url: `${SITE}/schedule/${v.slug}`,
      discounts: { pushkin: false, school: false, student: false, child: false, pensioner: false },
      advantages: [],
    });
  }

  const date = dates[0];
  let currentCinema = `pyat-zvezd-${VENUES[0].slug}`;
  let html;
  try {
    html = await fetchText(`${SITE}/schedule`, { retries: 3, timeout: 30000 });
  } catch (e) {
    log(`  Пять Звёзд: ${e.message}`);
    return { chain, cinemas, films, sessions, note: 'расписание недоступно' };
  }

  const items = html.split('<div class="creation-schedule-item">').slice(1);

  for (const item of items) {
    const detailsId = item.match(/href="\/details\/(\d+)"/)?.[1];
    const title = decodeEntities(
      stripTags(item.match(/<div class="creation-title">([\s\S]*?)<\/div>/)?.[1] ?? '')
    );
    if (!title) continue;

    const info = stripTags(item.match(/<div class="creation-genre">([\s\S]*?)<\/div>/)?.[1] ?? '');
    const duration = info.match(/(\d+)\s*мин/)?.[1];
    const age = item.match(/<div class="creation-restrict">\s*(\d+)\+/)?.[1];
    const poster = item.match(/<img src="(\/storage_cache\/[^"]+)"/)?.[1];
    const markers = stripTags(item.match(/<div class="creation-markers">([\s\S]*?)<\/div>/)?.[1] ?? '');
    const isPushkin = /пушкин/i.test(markers) || /пушкин/i.test(item.slice(0, 3000));
    const genres = info
      .replace(/,\s*\d+\s*мин/, '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !/мин/.test(s) && !COUNTRIES.has(s));

    const key = detailsId ?? title;
    if (!filmKey.has(key)) {
      const id = `pyat-zvezd-f-${key}`;
      filmKey.set(key, id);
      films.push({
        id,
        chain: chain.id,
        title,
        poster: poster ? `${SITE}${poster}` : null,
        age: age ? Number(age) : null,
        duration: duration ? Number(duration) : null,
        year: null,
        genres,
        releaseDate: null,
        isPushkin,
        isArtfilm: false,
        url: detailsId ? `${SITE}/details/${detailsId}` : `${SITE}/schedule`,
      });
    }

    for (const m of item.matchAll(
      /<div class="cinema-name">([^<]+)<\/div>|class="session([^"]*)" title="([^"]*)" onclick="ticketManager\.session\(&#039;([a-f0-9-]+)&#039;,\s*(\d+)\);">([0-2]?\d:[0-5]\d)</g
    )) {
      if (m[1]) {
        const venue = VENUES.find((v) => v.name === m[1].trim());
        if (venue) currentCinema = `pyat-zvezd-${venue.slug}`;
        continue;
      }
      const [, , cls, hall, uuid, sid, time] = m;
      const cinemaId = currentCinema;
      if (uuid) cinemaByUuid.set(uuid, cinemaId);

      sessions.push({
        id: `pyat-zvezd-s-${sid}`,
        chain: chain.id,
        cinemaId: cinemaByUuid.get(uuid) ?? cinemaId,
        filmId: filmKey.get(key),
        date,
        time,
        price: null,
        format: null,
        hall: hall || null,
        hallSeats: null,
        isPushkin,
        past: /session-past/.test(cls),
        attributes: [],
        buyUrl: `${SITE}/schedule`,
      });
    }
  }

  for (const c of cinemas) {
    c.discounts.pushkin = sessions.some((s) => s.cinemaId === c.id && s.isPushkin);
  }

  log(`  Пять Звёзд: ${sessions.length} сеансов, ${films.length} фильмов`);
  return { chain, cinemas, films, sessions };
}
