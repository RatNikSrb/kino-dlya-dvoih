import { fetchText, stripTags, decodeEntities } from '../lib/http.mjs';
import { geocode } from '../lib/geocode.mjs';

const SITE = 'https://www.mirage.ru';

export const chain = {
  id: 'mirage',
  name: 'Мираж Синема',
  site: SITE,
  color: '#8e5bd6',
};

function parseCinemaList(html) {
  const out = [];
  for (const m of html.matchAll(
    /<a href="\/msk\/cinema\/(\d+)\/" class="cinema-item"[\s\S]*?<\/a>/g
  )) {
    const block = m[0];
    const id = m[1];
    const name = stripTags(block.match(/<span class="name">([\s\S]*?)<\/span>/)?.[1] ?? '');
    const metro = [...block.matchAll(/data-color="(#[0-9a-fA-F]{6})"><\/span>\s*([^<]+)/g)].map((x) => ({
      name: x[2].trim(),
      color: x[1],
    }));
    out.push({ id, name: name || `Мираж ${id}`, metro });
  }
  return out;
}

function parseSessions(html, cinemaId, date) {
  const out = [];
  const address = stripTags(html.match(/<div class="adds">([\s\S]*?)<\/div>/)?.[1] ?? '');
  const cinemaName = stripTags(html.match(/<div class="md-title">\s*<a[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? '');
  const blocks = html.split('<div class="session">').slice(1);

  for (const b of blocks) {
    const ticket = b.match(/href="(\/ticket(?:_new)?\/[a-f0-9-]+\/)"/)?.[1];
    const title = decodeEntities(stripTags(b.match(/<div class="title">([\s\S]*?)<\/div>/)?.[1] ?? ''));
    if (!ticket || !title) continue;

    const poster = b.match(/<img src="(https:\/\/cdn\.mirage\.ru\/images\/film\/[^"]+)"/)?.[1] ?? null;
    const filmId = poster?.match(/\/film\/(\d+)\//)?.[1] ?? null;
    const genres = stripTags(b.match(/<div class="genre">([\s\S]*?)<\/div>/)?.[1] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const hall = stripTags(b.match(/<span class="(?:blue|red)">([^<]*Зал[^<]*)<\/span>/)?.[1] ?? '');
    const time = b.match(/<div class="time">([0-2]?\d:[0-5]\d)<\/div>/)?.[1];
    const age = b.match(/<div class="age">(\d+)\+<\/div>/)?.[1];
    const format = stripTags(b.match(/<div class="format">([\s\S]*?)<\/div>/)?.[1] ?? '');
    const priceMatch = b.match(/(\d[\d\s]{2,7})\s*(?:\/\s*(\d[\d\s]{2,7}))?\s*₽/);
    const stocks = stripTags(b.match(/<div class="stocks">([\s\S]*?)<\/div>\s*<\/a>/)?.[1] ?? '');

    if (!time) continue;

    out.push({
      ticketUrl: `${SITE}${ticket}`,
      title,
      filmId,
      poster,
      genres,
      hall: hall || null,
      time,
      date,
      age: age ? Number(age) : null,
      format: format || null,
      price: priceMatch ? Number(priceMatch[1].replace(/\s/g, '')) : null,
      priceStandard: priceMatch?.[2] ? Number(priceMatch[2].replace(/\s/g, '')) : null,
      stocks,
      cinemaId,
      address,
    });
  }
  return { address, cinemaName, sessions: out };
}

export async function scrape({ dates = [], log = console.log } = {}) {
  const listHtml = await fetchText(`${SITE}/msk/cinemas/`);
  const list = parseCinemaList(listHtml);
  if (!list.length) throw new Error('не найден список кинотеатров Мираж в Москве');

  const cinemas = [];
  const films = [];
  const filmKey = new Map();
  const sessions = [];

  for (const c of list) {
    let address = '';
    let cinemaName = '';
    const perDate = new Map();

    for (const date of dates) {
      const dd = date.slice(8, 10);
      const mm = date.slice(5, 7);
      const yyyy = date.slice(0, 4);
      const url = `${SITE}/msk/schedule/cinema/${c.id}/?date=${dd}.${mm}.${yyyy}`;
      try {
        const html = await fetchText(url, { retries: 1 });
        const parsed = parseSessions(html, c.id, date);
        if (parsed.address) address = parsed.address;
        if (parsed.cinemaName) cinemaName = parsed.cinemaName;
        perDate.set(date, parsed.sessions);
      } catch (e) {
        log(`  Мираж ${c.id} ${date}: ${e.message}`);
      }
    }

    const all = [...perDate.values()].flat();
    const displayName = cinemaName || c.name;
    const geo = await geocode(`Мираж Синема ${displayName}, ${address}, Москва`);

    cinemas.push({
      id: `mirage-${c.id}`,
      chain: chain.id,
      name: `Мираж ${displayName}`,
      address: address ? `Москва, ${address}` : 'Москва',
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      metro: c.metro,
      halls: [],
      formats: [],
      phone: null,
      url: `${SITE}/msk/cinema/${c.id}/`,
      discounts: { pushkin: false, school: false, student: false, child: false, pensioner: false },
      advantages: [],
    });

    for (const s of all) {
      const key = s.title;
      if (!filmKey.has(key)) {
        const id = `mirage-f-${filmKey.size + 1}`;
        filmKey.set(key, id);
        films.push({
          id,
          chain: chain.id,
          title: s.title,
          poster: s.poster,
          age: s.age,
          duration: null,
          year: null,
          genres: s.genres,
          releaseDate: null,
          isPushkin: false,
          isArtfilm: false,
          url: `${SITE}/msk/`,
        });
      }
      sessions.push({
        id: `mirage-s-${s.ticketUrl.split('/').filter(Boolean).pop()}`,
        chain: chain.id,
        cinemaId: `mirage-${c.id}`,
        filmId: filmKey.get(key),
        date: s.date,
        time: s.time,
        price: s.price,
        priceStandard: s.priceStandard,
        format: s.format,
        hall: s.hall,
        hallSeats: null,
        attributes: s.stocks ? [s.stocks] : [],
        buyUrl: s.ticketUrl,
      });
    }
    log(`  Мираж ${displayName}: ${all.length} сеансов`);
  }

  return { chain, cinemas, films, sessions };
}
