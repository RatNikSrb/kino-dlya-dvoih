import { fetchText } from '../lib/http.mjs';
import { geocode } from '../lib/geocode.mjs';

const SITE = 'https://cinemastar.ru';

export const chain = {
  id: 'cinemastar',
  name: 'Синема Стар',
  site: SITE,
  color: '#e07b39',
};

const CANDIDATES = [
  ['erevan-plaza', 'Синема Стар Ереван Плаза'],
  ['na-leninskom', 'Синема Стар на Ленинском проспекте'],
  ['maryina-roscha', 'Синема Стар Марьина Роща'],
  ['na-akademicheskoy', 'Синема Стар на Академической'],
  ['dmitrovka', 'Синема Стар Дмитровка'],
  ['evropark', 'Синема Стар Европарк'],
  ['seligerskaya', 'Синема Стар Селигерская'],
  ['reutov', 'Синема Стар Реутов'],
  ['avenue', 'Синема Стар Авеню'],
  ['prince-plaza', 'Синема Стар Принц Плаза'],
  ['kvartal', 'Синема Стар Квартал'],
  ['tver', 'Синема Стар Тверь'],
];

const inMoscow = (g) => g && g.lat > 55.5 && g.lat < 56.05 && g.lng > 37.2 && g.lng < 38.1;

export async function scrape({ log = console.log } = {}) {
  const cinemas = [];

  let childInfo = '';
  try {
    childInfo = await fetchText(`${SITE}/page/detskij-bilet`, { retries: 0 });
  } catch {
    /* страница может отсутствовать */
  }

  for (const [slug, query] of CANDIDATES) {
    const geo = await geocode(`${query}, Москва`);
    if (!inMoscow(geo)) {
      log(`  Синема Стар ${slug}: вне Москвы, пропуск`);
      continue;
    }
    cinemas.push({
      id: `cinemastar-${slug}`,
      chain: chain.id,
      name: query,
      address: geo.displayName ?? 'Москва',
      lat: geo.lat,
      lng: geo.lng,
      metro: [],
      halls: [],
      formats: [],
      phone: null,
      url: `${SITE}/cinema/${slug}`,
      discounts: {
        pushkin: false,
        school: /школьн|классом/i.test(childInfo),
        student: false,
        child: /детск/i.test(childInfo),
        pensioner: false,
      },
      advantages: [],
    });
    log(`  Синема Стар ${query}: ok`);
  }

  return {
    chain,
    cinemas,
    films: [],
    sessions: [],
    note: 'кинотеатры и льготы; расписание рендерится клиентом и недоступно для чтения',
  };
}
