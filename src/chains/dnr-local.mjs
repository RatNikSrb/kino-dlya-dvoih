// Макеевка, Горловка, Мелитополь: онлайн-расписания в машиночитаемом виде нет —
// сайты сетей (kinoplan/soyuz-film) отдают расписание только JS-виджетом, агрегаторы
// (kinofilms.ua) блокируют запросы с датацентров. Кинотеатры добавляем карточками
// с реальными контактами; сеансы там публикуются в соцсетях.
export const chain = {
  id: 'dnr',
  name: 'Местные кинотеатры',
  site: null,
  color: '#8a7a55',
};

export const EXTRA_CITIES = [
  {
    slug: 'makeevka', name: 'Макеевка',
    cinemas: [{
      id: 'dnr-makeevka-soyuz', name: 'Кинотеатр «Союз»',
      address: 'ул. Ленина, 52/16', lat: 48.0533, lng: 37.9116,
      phone: '+7 (949) 378-88-16', url: 'https://vk.com/kinomakeevka',
    }],
  },
  {
    slug: 'gorlovka', name: 'Горловка',
    cinemas: [{
      id: 'dnr-gorlovka-ramzes', name: 'Кинотеатр «Рамзес»',
      address: 'ул. Победы, 24', lat: 48.3019, lng: 38.0745,
      phone: null, url: 'https://vk.com/kinoteatr_ramzes',
    }],
  },
  {
    slug: 'mariupol', name: 'Мариуполь',
    cinemas: [{
      id: 'dnr-mariupol-savona', name: 'Кинотеатр «Савона»',
      address: 'просп. Строителей, 134', lat: 47.11078, lng: 37.524211,
      phone: '+7 (949) 499-97-48', url: 'https://kinoteatr-savona.ru',
    }],
  },
  {
    slug: 'melitopol', name: 'Мелитополь',
    cinemas: [{
      id: 'dnr-melitopol-pobeda', name: 'Кинотеатр «Победа»',
      address: 'ул. Брив-ла-Гайард, 2', lat: 46.8535, lng: 35.3741,
      phone: '+7 (990) 109-21-07', url: 'https://vk.com/pobedamel',
    }],
  },
];

export function buildCity(slug) {
  const city = EXTRA_CITIES.find((c) => c.slug === slug);
  if (!city) return { cinemas: [], films: [], sessions: [] };
  return {
    cinemas: city.cinemas.map((c) => ({
      id: c.id,
      chain: chain.id,
      citySlug: city.slug,
      name: c.name,
      address: c.address,
      lat: c.lat,
      lng: c.lng,
      metro: [],
      halls: [],
      formats: [],
      phone: c.phone,
      url: c.url,
      discounts: { pushkin: false, school: false, student: false, child: false, pensioner: false },
      advantages: [],
    })),
    films: [],
    sessions: [],
  };
}
