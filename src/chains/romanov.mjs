import { geocode } from '../lib/geocode.mjs';

const SITE = 'https://romanov-cinema.ru';

export const chain = {
  id: 'romanov',
  name: 'Романов Синема',
  site: SITE,
  color: '#b08d57',
};

export async function scrape({ log = console.log } = {}) {
  const geo = await geocode('Романов Синема, Москва');
  if (!geo) {
    log('  Романов: геокодирование не удалось');
    return { chain, cinemas: [], films: [], sessions: [], note: 'не удалось определить адрес' };
  }

  const cinema = {
    id: 'romanov-1',
    chain: chain.id,
    name: 'Романов Синема',
    address: geo.displayName ?? 'Москва',
    lat: geo.lat,
    lng: geo.lng,
    metro: [],
    halls: [{ name: 'Зал', seats: null }],
    formats: [],
    phone: '+7 495 2666454',
    url: SITE,
    discounts: { pushkin: false, school: false, student: false, child: false, pensioner: false },
    advantages: ['Премиальный трёхзальный кинотеатр', 'Обслуживание в зале', 'Частные показы'],
  };

  log('  Романов Синема: ok (расписание на сайте)');
  return {
    chain,
    cinemas: [cinema],
    films: [],
    sessions: [],
    note: 'премиальный кинотеатр; расписание и бронь — на сайте или по телефону',
  };
}
