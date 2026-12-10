import { fetchText, stripTags } from '../lib/http.mjs';
import { geocode } from '../lib/geocode.mjs';

const SITE = 'https://luxorfilm.ru';

export const chain = {
  id: 'luxor',
  name: 'Люксор',
  site: SITE,
  color: '#d4a017',
};

function extractArray(src, varName) {
  const re = new RegExp(`${varName}\\s*=\\s*\\[`);
  const m = re.exec(src);
  if (!m) return null;
  const start = m.index + m[0].length - 1;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(src.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export async function scrape({ dates = [], log = console.log } = {}) {
  const listHtml = await fetchText(`${SITE}/cinema`);
  const slugs = [...new Set([...listHtml.matchAll(/\/cinema\/([a-z0-9-]+)\/seances/g)].map((m) => m[1]))];

  const cinemas = [];
  const films = [];
  const filmKey = new Map();
  const sessions = [];

  for (const slug of slugs) {
    let html;
    try {
      html = await fetchText(`${SITE}/cinema/${slug}/seances`, { retries: 3, timeout: 30000 });
    } catch (e) {
      log(`  Люксор ${slug}: ${e.message}`);
      continue;
    }

    const filmsAll = extractArray(html, 'filmsAll');
    if (!filmsAll?.length) {
      log(`  Люксор ${slug}: нет расписания`);
      continue;
    }

    const info = html.match(/<div class="info_city">([\s\S]*?)<\/div>/)?.[1] ?? '';
    const city = stripTags(info.match(/<h2>([\s\S]*?)<\/h2>/)?.[1] ?? '');
    const name = stripTags(info.match(/<h3>([\s\S]*?)<\/h3>/)?.[1] ?? '') || `Люксор ${slug}`;
    const address = stripTags(info.match(/<h3>[\s\S]*?<\/h3>\s*<p>([\s\S]*?)<\/p>/)?.[1] ?? '');

    if (city && !/Москва/i.test(city)) {
      log(`  Люксор ${slug}: ${city} — не Москва, пропуск`);
      continue;
    }

    const geo = await geocode(`${name}, ${address}, Москва`);
    const cinemaId = `luxor-${slug}`;

    cinemas.push({
      id: cinemaId,
      chain: chain.id,
      name,
      address: address ? `Москва, ${address}` : 'Москва',
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      metro: [],
      halls: [],
      formats: [],
      phone: null,
      url: `${SITE}/cinema/${slug}/seances`,
      discounts: {
        pushkin: filmsAll.some((f) => f.pushkin || f.seances?.some((s) => s.pushkin_id)),
        school: /школьн/i.test(html),
        student: /студент/i.test(html),
        child: /детск/i.test(html),
        pensioner: /пенсионер/i.test(html),
      },
      advantages: [],
    });

    let count = 0;
    for (const f of filmsAll) {
      const key = String(f.id);
      if (!filmKey.has(key)) {
        const id = `luxor-f-${key}`;
        filmKey.set(key, id);
        films.push({
          id,
          chain: chain.id,
          title: f.title,
          poster: f.poster ? `${SITE}${f.poster}` : null,
          age: f.age_rating ? Number(f.age_rating) : null,
          duration: f.duration ? Number(String(f.duration).replace(/\D/g, '')) || null : null,
          year: f.year ? Number(f.year) : null,
          genres: f.genres ?? [],
          releaseDate: f.release_date ? String(f.release_date).slice(0, 10) : null,
          isPushkin: Boolean(f.pushkin),
          isArtfilm: false,
          url: `${SITE}/films/${f.slug ?? ''}`,
        });
      }
      for (const s of f.seances ?? []) {
        sessions.push({
          id: `luxor-s-${s.id}`,
          chain: chain.id,
          cinemaId,
          filmId: filmKey.get(key),
          date: dates[0],
          time: s.time,
          price: s.minprice ?? null,
          priceStandard: s.maxprice ?? null,
          format: s.tech ?? null,
          hall: s.hall ?? null,
          hallSeats: null,
          isPushkin: Boolean(s.pushkin_id),
          attributes: (s.places ?? []).map((p) => p.PlaceTypeName).filter(Boolean),
          buyUrl: `${SITE}/cinema/${slug}/seances`,
        });
        count++;
      }
    }
    log(`  Люксор ${name}: ${count} сеансов`);
  }

  return { chain, cinemas, films, sessions };
}
