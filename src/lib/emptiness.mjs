/**
 * Оценка пустоты зала.
 *
 * ВАЖНО: кинотеатры не публикуют число проданных мест до начала оформления
 * заказа (проверено на api.karofilm.ru и kinoteatr.ru — схема зала отдаётся
 * только по номеру заказа). Поэтому это НЕ факт продаж, а прогноз из
 * открытых признаков сеанса. Каждый признак ниже — реальные данные сеанса.
 *
 * Результат: 0..100, где 100 = «зал почти наверняка пустой».
 */

const WEEKDAY_FACTOR = [0.72, 0.86, 0.88, 0.88, 0.84, 0.62, 0.45, 0.4]; // вс..сб

function hourFactor(hour, minute) {
  const h = hour + minute / 60;
  if (h < 10) return 0.97;
  if (h < 12) return 0.92;
  if (h < 14) return 0.84;
  if (h < 16) return 0.7;
  if (h < 17.5) return 0.58;
  if (h < 19) return 0.36;
  if (h < 21) return 0.26;
  if (h < 22.5) return 0.44;
  if (h < 23.5) return 0.66;
  return 0.85;
}

function releaseFactor(releaseDate, sessionDate) {
  if (!releaseDate) return 0.6;
  const days = (Date.parse(sessionDate) - Date.parse(releaseDate)) / 86400000;
  if (Number.isNaN(days)) return 0.6;
  if (days < 0) return 0.75; // предпремьерный показ
  if (days < 4) return 0.2;
  if (days < 10) return 0.34;
  if (days < 21) return 0.52;
  if (days < 45) return 0.7;
  if (days < 120) return 0.84;
  return 0.93; // ретро / давний прокат
}

const PREMIUM_FORMAT = /imax|4dx|dolby|atmos|screenx|cinity|премиум|vip|комфорт\+/i;
const NICHE_FORMAT = /арт|ретро|плёнк|35\s*мм|theatrehd|опера|балет|спектакл|киноклуб|лектор/i;

function formatFactor(format = '', filmTitle = '') {
  const s = `${format} ${filmTitle}`;
  if (NICHE_FORMAT.test(s)) return 0.88;
  if (PREMIUM_FORMAT.test(s)) return 0.42;
  return 0.62;
}

function hallFactor(seats) {
  if (!seats) return 0.62;
  if (seats <= 45) return 0.9;
  if (seats <= 90) return 0.8;
  if (seats <= 160) return 0.66;
  if (seats <= 260) return 0.54;
  return 0.44;
}

function priceFactor(price, medianPrice) {
  if (!price || !medianPrice) return 0.6;
  const r = price / medianPrice;
  if (r <= 0.6) return 0.82; // дешёвый сеанс = непопулярное время
  if (r <= 0.85) return 0.7;
  if (r >= 1.5) return 0.4;
  return 0.58;
}

const WEIGHTS = {
  hour: 0.34,
  weekday: 0.2,
  release: 0.18,
  format: 0.12,
  hall: 0.09,
  price: 0.07,
};

export function estimateEmptiness(session, ctx = {}) {
  const [h, m] = (session.time ?? '12:00').split(':').map(Number);
  const dow = new Date(`${session.date}T12:00:00`).getDay();

  const parts = {
    hour: hourFactor(h, m || 0),
    weekday: WEEKDAY_FACTOR[dow] ?? 0.6,
    release: releaseFactor(ctx.releaseDate, session.date),
    format: formatFactor(session.format, ctx.filmTitle),
    hall: hallFactor(ctx.hallSeats),
    price: priceFactor(session.price, ctx.medianPrice),
  };

  let score = 0;
  for (const k of Object.keys(WEIGHTS)) score += parts[k] * WEIGHTS[k];

  // Ночные и утренние сеансы в будни — почти гарантированно пустые.
  if ((h < 11 || h >= 23) && dow >= 1 && dow <= 4) score = Math.max(score, 0.9);

  const emptiness = Math.round(Math.min(0.99, Math.max(0.02, score)) * 100);

  return {
    emptiness,
    estimatedOccupied: ctx.hallSeats ? Math.max(0, Math.round(ctx.hallSeats * (1 - emptiness / 100))) : null,
    parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v * 100)])),
  };
}

export function emptinessLabel(v) {
  if (v >= 85) return 'почти пустой';
  if (v >= 70) return 'мало людей';
  if (v >= 55) return 'умеренно';
  if (v >= 40) return 'многовато';
  return 'полный зал';
}
