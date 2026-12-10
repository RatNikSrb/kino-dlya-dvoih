import { fetchJson } from '../lib/http.mjs';

const API = 'https://api.karofilm.ru';
const CITY_MOSCOW = 1;

export const chain = {
  id: 'karo',
  name: 'КАРО',
  site: 'https://karofilm.ru',
  color: '#e0483c',
};

export async function scrape({ log = console.log } = {}) {
  const dir = await fetchJson(`${API}/directory/${CITY_MOSCOW}`);
  const d = dir.data;

  const formats = new Map(d.format.map((f) => [f.id, f.name]));
  const genres = new Map(d.genre.map((g) => [g.id, g.name]));
  const attributes = new Map(d.attributes.map((a) => [a.id, a.name]));

  const cinemas = d.theatre
    .filter((t) => t.city_id === CITY_MOSCOW)
    .map((t) => ({
      id: `karo-${t.id}`,
      chain: chain.id,
      name: `КАРО ${t.name}`,
      address: t.address,
      lat: t.latitude,
      lng: t.longitude,
      metro: (t.metro ?? []).map((name) => ({ name, color: null })),
      halls: [],
      formats: t.formats ?? [],
      phone: t.phone_support ?? null,
      url: `${chain.site}/cinema/${t.id}`,
      discounts: {
        pushkin: false, // уточняется по фильмам (is_pushkin)
        school: false,
        student: false,
        child: false,
        pensioner: false,
      },
      advantages: (t.advantages ?? []).map((id) => attributes.get(id)).filter(Boolean),
    }));

  const films = d.movie.map((m) => ({
    id: `karo-f-${m.id}`,
    chain: chain.id,
    sourceId: m.id,
    title: m.name,
    poster: m.media?.poster_image ?? null,
    age: m.age_restriction ?? null,
    duration: m.duration || null,
    year: m.issue_year ?? null,
    director: m.director ?? null,
    genres: (m.genres ?? []).map((id) => genres.get(id)).filter(Boolean),
    releaseDate: m.rental_date ?? null,
    isPushkin: Boolean(m.is_pushkin),
    isArtfilm: Boolean(m.is_artfilm),
    sticker: m.sticker || null,
    url: `${chain.site}/film/${m.id}`,
  }));

  const filmById = new Map(films.map((f) => [f.sourceId, f]));
  const sessions = [];

  for (const c of d.theatre.filter((t) => t.city_id === CITY_MOSCOW)) {
    try {
      const sched = await fetchJson(`${API}/cinema-schedule?cinema_id=${c.id}&schema=flat`);
      for (const s of sched.data?.items ?? []) {
        const film = filmById.get(s.film_id);
        sessions.push({
          id: `karo-s-${s.id}`,
          chain: chain.id,
          sourceId: s.id,
          cinemaId: `karo-${c.id}`,
          filmId: film?.id ?? null,
          date: s.date,
          time: s.time,
          price: s.standard_price ? Math.round(s.standard_price / 100) : null,
          format: formats.get(s.format_id) ?? null,
          hall: null,
          hallSeats: null,
          attributes: (s.attribute_ids ?? []).map((id) => attributes.get(id)).filter(Boolean),
          buyUrl: `${chain.site}/cinema/${c.id}?scheduleMode=hall&date=${s.date}`,
        });
      }
      log(`  КАРО ${c.name}: ${sched.data?.items?.length ?? 0} сеансов`);
    } catch (e) {
      log(`  КАРО ${c.name}: ошибка ${e.message}`);
    }
  }

  // Пушкинская карта проставляется на уровне фильма — переносим на кинотеатры,
  // где есть хотя бы один такой фильм в расписании.
  const pushkinFilms = new Set(films.filter((f) => f.isPushkin).map((f) => f.id));
  const cinemaHasPushkin = new Set(
    sessions.filter((s) => pushkinFilms.has(s.filmId)).map((s) => s.cinemaId)
  );
  for (const c of cinemas) c.discounts.pushkin = cinemaHasPushkin.has(c.id);

  return { chain, cinemas, films, sessions };
}
