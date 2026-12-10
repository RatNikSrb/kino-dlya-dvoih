import { estimateEmptiness } from './emptiness.mjs';

// Общая постобработка сеансов: вместимость зала, медианная цена сети,
// оценка пустоты, метка времени. Используется полным и быстрым сбором.
export function finalizeSessions(sessions, films, cinemas) {
  const filmById = new Map(films.map((f) => [f.id, f]));
  const cinemaById = new Map(cinemas.map((c) => [c.id, c]));

  const medianByChain = new Map();
  for (const chainId of new Set(sessions.map((s) => s.chain))) {
    const prices = sessions
      .filter((s) => s.chain === chainId && s.price)
      .map((s) => s.price)
      .sort((a, b) => a - b);
    medianByChain.set(chainId, prices.length ? prices[Math.floor(prices.length / 2)] : null);
  }

  for (const s of sessions) {
    const film = filmById.get(s.filmId);
    const cinema = cinemaById.get(s.cinemaId);
    const hallSeats =
      s.hallSeats ??
      (cinema?.halls?.length
        ? cinema.halls.find((h) => h.name && s.hall && h.name.replace(/\s/g, '') === s.hall.replace(/\s/g, ''))?.seats ??
          (cinema.halls.length === 1 ? cinema.halls[0].seats : null)
        : null) ??
      null;

    const est = estimateEmptiness(s, {
      releaseDate: film?.releaseDate ?? null,
      filmTitle: film?.title ?? '',
      hallSeats,
      medianPrice: medianByChain.get(s.chain),
    });

    s.ts = Date.parse(`${s.date}T${s.time}:00+03:00`);
    s.emptiness = est.emptiness;
    s.estimatedOccupied = est.estimatedOccupied;
    s.hallSeats = hallSeats;
    s.emptinessParts = est.parts;
    if (film?.isPushkin || s.isPushkin) s.isPushkin = true;
  }

  sessions.sort((a, b) => a.ts - b.ts);
  return sessions;
}

export function moscowToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}