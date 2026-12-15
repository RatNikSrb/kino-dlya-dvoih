const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const targets = [
  ['mariupol-schedule-plain', 'https://www.afisha.ru/mariupol/schedule_cinema/'],
  ['mariupol-cinema-list', 'https://www.afisha.ru/mariupol/cinema/cinema_list/'],
  ['mariupol-savona-page', 'https://www.afisha.ru/mariupol/cinema/savona-200636/'],
  ['savona-site', 'https://kinoteatr-savona.ru/'],
  ['savona-site-afisha', 'https://kinoteatr-savona.ru/afisha'],
  ['savona-site-seansy', 'https://kinoteatr-savona.ru/seansy'],
  ['afisha-dn-savona', 'https://www.afisha-dn.ru/theatres/savona'],
];
for (const [name, url] of targets) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ru-RU,ru;q=0.9' }, signal: AbortSignal.timeout(20000), redirect: 'follow' });
    const t = await r.text();
    const geo = t.match(/"geo":\{"latitude":([\d.-]+),"longitude":([\d.-]+)/)?.slice(1) ?? null;
    const tel = t.match(/"telephone":\["([^"]+)"/)?.[1] ?? null;
    console.log(`${name}: ${r.status} len=${t.length} films=${(t.match(/class="oP17O"/g) ?? []).length} grids=${(t.match(/SESSIONS-GRID/g) ?? []).length} times=${(t.match(/class="WVR9s"/g) ?? []).length} geo=${geo} tel=${tel} ms=${Date.now() - t0} final=${r.url}`);
  } catch (e) {
    console.log(`${name}: FAIL ${e.message} ms=${Date.now() - t0}`);
  }
}