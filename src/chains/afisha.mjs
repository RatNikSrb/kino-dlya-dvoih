import { fetchText, decodeEntities, stripTags } from '../lib/http.mjs';

const SITE = 'https://www.afisha.ru';

export const chain = {
  id: 'afisha',
  name: 'Афиша.ру',
  site: SITE,
  color: '#417f8c',
};

const clean = (s) => decodeEntities(String(s ?? '')).replace(/\s+/g, ' ').trim();

// Полный список городов живёт в футере любой страницы кинотеатров.
const footerCities = (html, bySlug) => {
  for (const m of html.matchAll(/href="\/([a-z0-9_-]+)\/cinema\/">([^<]{2,40})<\/a>/g)) {
    const name = clean(m[2]);
    if (!name || name === 'КИНО' || name === 'Кино') continue;
    if (!bySlug.has(m[1])) bySlug.set(m[1], name);
  }
};

export async function listCities() {
  const html = await fetchText(`${SITE}/msk/cinema/cinema_list/`, { retries: 1 });
  const bySlug = new Map();
  footerCities(html, bySlug);
  // В списке кинотеатров футер урезан; полный список городов — на странице кинотеатра.
  if (bySlug.size < 300) {
    const first = html.match(/href="(\/[a-z0-9_-]+\/cinema\/[a-z0-9-]+\/)"/)?.[1];
    if (first) footerCities(await fetchText(SITE + first, { retries: 1 }), bySlug);
  }
  if (!bySlug.has('msk')) bySlug.set('msk', 'Москва');
  if (!bySlug.has('spb')) bySlug.set('spb', 'Санкт-Петербург');
  return [...bySlug.entries()].map(([slug, name]) => ({ slug, name }));
}

function parseSchedule(html, citySlug) {
  const films = [];
  for (const chunk of html.split('<div class="oP17O"').slice(1)) {
    const prod = chunk.match(/schedule_cinema_product\/([a-z0-9-]+)\//)?.[1];
    const title = clean(chunk.match(/title="([^"]+)"/)?.[1]);
    if (!prod || !title) continue;
    const meta = clean(chunk.match(/data-test="ITEM-META">([^<]*)</)?.[1] ?? '');
    const year = Number(meta.match(/\b(19|20)\d{2}\b/)?.[0]) || null;
    const genres = meta.replace(/^\d{4},?\s*/, '').split(',').map((g) => g.trim()).filter(Boolean);
    films.push({
      id: `af-f-${prod}`,
      chain: chain.id,
      sourceId: prod,
      title,
      poster: chunk.match(/<img data-test="IMAGE ITEM-IMAGE"[^>]*src="([^"]+)"/)?.[1] ?? null,
      age: null,
      duration: null,
      year,
      director: null,
      genres,
      releaseDate: null,
      isPushkin: false,
      isArtfilm: false,
      sticker: null,
      rating: Number(chunk.match(/data-test="RATING">([\d.]+)</)?.[1]) || null,
      url: `${SITE}/movie/${prod}/`,
      product: `${SITE}/${citySlug}/schedule_cinema_product/${prod}/`,
    });
  }
  return films;
}

function parseProduct(html, citySlug, film, date, geo) {
  const cinemas = [];
  const sessions = [];
  for (const chunk of html.split('<div class="PqAdz" data-test="ITEM">').slice(1)) {
    const link = chunk.match(/href="\/([a-z0-9_-]+)\/cinema\/([a-z0-9-]+)\/"/);
    if (!link) continue;
    const [, cinCity, cinSlug] = link;
    const name = clean(chunk.match(/data-test="LINK ITEM-URL ITEM-NAME"[^>]*>([^<]+)</)?.[1]);
    if (!name) continue;
    const address = clean(chunk.match(/data-test="ITEM-META">([^<]*)</)?.[1] ?? '');
    const metro = [...chunk.matchAll(/data-test="LINK METRO"[\s\S]*?color:(#[0-9a-fA-F]{6})[\s\S]*?<span class="P2XgK">([^<]+)</g)]
      .map((m) => ({ name: clean(m[2]), color: m[1] }));
    const id = `af-${cinCity}-${cinSlug}`;
    if (!cinemas.some((c) => c.id === id)) {
      const g = geo.get(id) ?? null;
      cinemas.push({
        id,
        chain: chain.id,
        citySlug: cinCity,
        name,
        address,
        lat: g?.lat ?? null,
        lng: g?.lng ?? null,
        metro,
        halls: [],
        formats: [],
        phone: g?.phone ?? null,
        url: `${SITE}/${cinCity}/cinema/${cinSlug}/`,
        discounts: { pushkin: false, school: false, student: false, child: false, pensioner: false },
        advantages: [],
        needsGeo: !g,
        geoUrl: `${SITE}/${cinCity}/cinema/${cinSlug}/`,
      });
    }
    const FMT = '<div class="fJdcc">';
    const grids = [...chunk.matchAll(/data-test="SESSIONS-GRID">/g)].map((m) => m.index);
    for (let k = 0; k < grids.length; k++) {
      const seg = chunk.slice(grids[k], grids[k + 1] ?? chunk.length);
      const fi = chunk.lastIndexOf(FMT, grids[k]);
      const format = fi >= 0 ? clean(chunk.slice(fi + FMT.length, chunk.indexOf('</div>', fi))) || null : null;
      for (const b of seg.matchAll(/<div class="ImmXK">([^<]*)<\/div>\s*<div class="WVR9s">([^<]*)<\/div>/g)) {
        const time = clean(b[2]);
        if (!/^\d{1,2}:\d{2}$/.test(time)) continue;
        const price = Number(clean(b[1]).replace(/[^\d]/g, '')) || null;
        sessions.push({
          id: `af-s-${cinCity}-${cinSlug}-${film.sourceId}-${date}-${time}`,
          chain: chain.id,
          citySlug: cinCity,
          cinemaId: id,
          filmId: film.id,
          date,
          time: time.padStart(5, '0'),
          price,
          format,
          hall: null,
          hallSeats: null,
          attributes: [],
          buyUrl: film.product,
        });
      }
    }
  }
  return { cinemas, sessions };
}

// Координаты и телефон — из ld+json страницы кинотеатра (кэшируются навсегда).
export async function fetchGeo(url) {
  const html = await fetchText(url, { retries: 1 });
  const m = html.match(/"geo":\{"latitude":([\d.-]+),"longitude":([\d.-]+)/);
  const phone = html.match(/"telephone":\["([^"]+)"/)?.[1] ?? null;
  if (!m) return null;
  return { lat: Number(m[1]), lng: Number(m[2]), phone };
}

export async function scrapeCity({ slug, today, log = () => {}, geo = new Map(), parallel = 4 }) {
  const sched = await fetchText(`${SITE}/${slug}/schedule_cinema/na-segodnya/`, { retries: 1 });
  const films = parseSchedule(sched, slug);
  const cinemas = [];
  const sessions = [];
  // Страницы фильмов независимы: в крупных городах их десятки, последовательный
  // обход делал полный сбор страны в разы дольше.
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(parallel, films.length) }, async () => {
    while (i < films.length) {
      const film = films[i++];
      try {
        const html = await fetchText(film.product, { retries: 1 });
        const r = parseProduct(html, slug, film, today, geo);
        for (const c of r.cinemas) if (!cinemas.some((x) => x.id === c.id)) cinemas.push(c);
        sessions.push(...r.sessions);
      } catch (e) {
        log(`  ${slug}/${film.sourceId}: ${e.message}`);
      }
      // Москва — сотни страниц: вежливый последовательный обход не включает
      // антибот Афиши, иначе пустые страницы получают все города после него.
      if (parallel === 1) await new Promise((r) => setTimeout(r, 200));
    }
  }));
  return { chain, cinemas, films, sessions };
}

export { parseProduct, parseSchedule };
export const strip = stripTags;
