import { fetchText, stripTags } from '../lib/http.mjs';

const SITE = 'https://cinema.moskino.ru';

export const chain = {
  id: 'moskino',
  name: 'Москино',
  site: SITE,
  color: '#3fa7d6',
};

const SLUGS = [
  'angara', 'vympel', 'zhukovskiy', 'iskra', 'kinopark', 'kosmos', 'mars',
  'molodezhnyy', 'muzeon', 'neva', 'rassvet', 'salyut', 'saturn', 'sokolniki',
  'sputnik', 'tula', 'fakel', 'chtivo', 'elbrus', 'yunost',
];

function extractVenue(html) {
  const key = '"lat":';
  let idx = html.indexOf(key);
  while (idx !== -1) {
    let depth = 0;
    let start = -1;
    for (let i = idx; i >= 0; i--) {
      const c = html[i];
      if (c === '}') depth++;
      else if (c === '{') {
        if (depth === 0) {
          start = i;
          break;
        }
        depth--;
      }
    }
    if (start >= 0) {
      let d = 0;
      let inStr = false;
      let esc = false;
      for (let i = start; i < html.length; i++) {
        const c = html[i];
        if (inStr) {
          if (esc) esc = false;
          else if (c === '\\') esc = true;
          else if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') inStr = true;
        else if (c === '{') d++;
        else if (c === '}') {
          d--;
          if (d === 0) {
            try {
              const o = JSON.parse(html.slice(start, i + 1));
              if (o.name && o.lat != null && o.lon != null) return o;
            } catch {
              /* не тот объект */
            }
            break;
          }
        }
      }
    }
    idx = html.indexOf(key, idx + 1);
  }
  return null;
}

function parseHalls(description = '') {
  const text = stripTags(description);
  const halls = [];
  for (const m of text.matchAll(/Зал\s*№?\s*(\d+)\s*[–—-]\s*(\d+)\s*(?:зрител|мест|чел)/gi)) {
    halls.push({ name: `Зал №${m[1]}`, seats: Number(m[2]) });
  }
  if (!halls.length) {
    const single = text.match(/(\d+)\s*(?:зрител|посадочн|мест)/i);
    if (single) halls.push({ name: 'Зал', seats: Number(single[1]) });
  }
  return halls;
}

function parseDiscounts(description = '') {
  const t = stripTags(description).toLowerCase();
  return {
    pushkin: /пушкинск/.test(t),
    school: /школьник/.test(t),
    student: /студент/.test(t),
    child: /детский билет|детей до|детск/.test(t),
    pensioner: /пенсионер/.test(t),
  };
}

export async function scrape({ log = console.log } = {}) {
  const cinemas = [];

  for (const slug of SLUGS) {
    try {
      const html = await fetchText(`${SITE}/cinemas/${slug}`, { retries: 1 });
      const v = extractVenue(html.replace(/\\\//g, '/'));
      if (!v) {
        log(`  Москино ${slug}: нет данных`);
        continue;
      }
      const halls = parseHalls(v.description);
      cinemas.push({
        id: `moskino-${slug}`,
        chain: chain.id,
        name: v.name,
        address: v.address,
        lat: v.lat,
        lng: v.lon,
        metro: (v.undergrounds ?? []).map((u) => ({ name: u.name, color: u.code ?? null })),
        halls,
        formats: [],
        phone: v.phone ?? null,
        url: `${SITE}/cinemas/${slug}`,
        discounts: parseDiscounts(v.description),
        advantages: [],
        workingHours: (v.workings ?? []).map((w) => `${w.name}: ${w.value}`),
      });
      log(`  Москино ${v.name}: залы=${halls.map((h) => h.seats).join('/') || '?'}`);
    } catch (e) {
      log(`  Москино ${slug}: ошибка ${e.message}`);
    }
  }

  // Сеансы Москино рендерятся клиентом и закрыты для чтения без сессии покупки.
  return { chain, cinemas, films: [], sessions: [], note: 'кинотеатры и льготы; расписание — на сайте' };
}
