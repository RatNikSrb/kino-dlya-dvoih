import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { p } from '../src/lib/paths.mjs';

const tpl = readFileSync(p('app/template.html'), 'utf8');
const data = JSON.parse(readFileSync(p('dist/data.json'), 'utf8'));

const smallPath = p('.cache/posters-small.json');
const small = existsSync(smallPath) ? JSON.parse(readFileSync(smallPath, 'utf8')) : {};
const posterKey = (u) => createHash('sha1').update(u).digest('hex').slice(0, 16);

// Компактная упаковка: только поля, нужные интерфейсу.
// В live.json постер — ключ (16 hex), сами картинки лежат в posters.json.
const slim = (resolvePosters) => ({
  generatedAt: data.generatedAt,
  today: data.today,
  dates: data.dates,
  city: data.city,
  disclaimer: data.disclaimer,
  sources: data.sources,
  cinemas: data.cinemas.map((c) => ({
    id: c.id, chain: c.chain, name: c.name, address: c.address,
    lat: c.lat, lng: c.lng, metro: c.metro, halls: c.halls, formats: c.formats,
    discounts: c.discounts, url: c.url, phone: c.phone,
    advantages: c.advantages, workingHours: c.workingHours,
  })),
  films: data.films.map((f) => ({
    id: f.id, chain: f.chain, title: f.title,
    poster: f.poster ? (resolvePosters ? small[posterKey(f.poster)] ?? null : posterKey(f.poster)) : null,
    age: f.age, duration: f.duration, genres: f.genres, year: f.year, director: f.director,
    sticker: f.sticker, isArtfilm: f.isArtfilm,
    releaseDate: f.releaseDate, isPushkin: f.isPushkin, url: f.url,
  })),
  sessions: data.sessions.map((s) => ({
    id: s.id, chain: s.chain, cinemaId: s.cinemaId, filmId: s.filmId,
    date: s.date, time: s.time, ts: s.ts, price: s.price,
    format: s.format, hall: s.hall, hallSeats: s.hallSeats,
    comfort: comfortOf(s.attributes), parts: s.emptinessParts,
    emptiness: s.emptiness, estimatedOccupied: s.estimatedOccupied,
    isPushkin: s.isPushkin, buyUrl: s.buyUrl,
  })),
});

// Комфорт зала для свидания: из маркетинговых атрибутов оставляем только смысл для зрителя.
const COMFORT = [
  ['recliner', /реклайнер/i],
  ['vip', /^(вип|премиум)$/i],
  ['privacy', /приватност/i],
  ['blanket', /плед/i],
  ['bar', /кинобар/i],
  ['sofa', /раскладн/i],
];
const comfortOf = (attrs) => COMFORT.filter(([, re]) => (attrs || []).some((a) => re.test(a))).map(([k]) => k);

const escapeScript = (s) => s.replace(/<\/script/gi, '<\\/script');
const inline = slim(true);
const leafletCss = readFileSync(p('app/vendor/leaflet.css'), 'utf8');
const leafletJs = readFileSync(p('app/vendor/leaflet.js'), 'utf8');

// Шрифты self-host: woff2 кириллица+латиница инлайнятся в CSS, без внешних CDN.
const faces = JSON.parse(readFileSync(p('app/fonts/fonts.json'), 'utf8'));
const fontsCss = faces.map((f) =>
  `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};font-display:swap;` +
  `src:url(data:font/woff2;base64,${readFileSync(p('app/fonts/' + f.file)).toString('base64')}) format('woff2');` +
  `unicode-range:${f.range};}`
).join('\n');

const html = tpl
  .replace('__FONTS__', () => fontsCss)
  .replace('__LEAFLET_CSS__', () => leafletCss)
  .replace('__LEAFLET_JS__', () => escapeScript(leafletJs))
  .replace('__DATA__', () => escapeScript(JSON.stringify(inline)));

writeFileSync(p('dist/index.html'), html);
writeFileSync(p('dist/live.json'), escapeScript(JSON.stringify(slim(false))));
const usedKeys = new Set(data.films.map((f) => f.poster).filter(Boolean).map(posterKey));
const posters = Object.fromEntries(Object.entries(small).filter(([k, v]) => v && usedKeys.has(k)));
writeFileSync(p('dist/posters.json'), JSON.stringify(posters));

// Artifact-версия больше не собирается: живая карта (тайлы) и опрос данных
// требуют сети, а Artifact запрещает любой сетевой доступ.
rmSync(p('dist/artifact.html'), { force: true });

console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} КБ`);
console.log(`dist/live.json ${(JSON.stringify(slim(false)).length / 1024).toFixed(0)} КБ, posters.json ${(JSON.stringify(posters).length / 1024).toFixed(0)} КБ`);
console.log(`кинотеатров ${inline.cinemas.length}, фильмов ${inline.films.length}, сеансов ${inline.sessions.length}`);