const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const targets = [
  ['afisha-msk-list', 'https://www.afisha.ru/msk/cinema/cinema_list/'],
  ['afisha-dn-product', 'https://www.afisha.ru/donetsk/schedule_cinema_product/elki-13-1003116/'],
  ['afisha-kazan-product', 'https://www.afisha.ru/kazan/schedule_cinema_product/golodnye-igry-rassvet-zhatvy-1001731/'],
  ['kinofilms-cities', 'https://www.kinofilms.ua/rus/cinemas/'],
  ['kinofilms-gorlovka', 'https://www.kinofilms.ua/rus/cinemas/city/76/'],
  ['karo', 'https://api.karofilm.ru/directory/1'],
];
for (const [name, url] of targets) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ru-RU,ru;q=0.9' }, signal: AbortSignal.timeout(20000), redirect: 'follow' });
    const t = await r.text();
    console.log(`${name}: ${r.status} len=${t.length} grids=${(t.match(/SESSIONS-GRID/g) ?? []).length} ms=${Date.now() - t0} final=${r.url}`);
  } catch (e) {
    console.log(`${name}: FAIL ${e.message} ms=${Date.now() - t0}`);
  }
}
