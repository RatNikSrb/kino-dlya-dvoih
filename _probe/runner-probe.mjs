const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const targets = [
  ['spb-schedule', 'https://www.afisha.ru/spb/schedule_cinema/na-segodnya/'],
  ['mariupol-schedule', 'https://www.afisha.ru/mariupol/schedule_cinema/na-segodnya/'],
  ['lugansk-schedule', 'https://www.afisha.ru/lugansk/schedule_cinema/na-segodnya/'],
  ['makeevka-schedule', 'https://www.afisha.ru/makeevka/schedule_cinema/na-segodnya/'],
  ['gorlovka-schedule', 'https://www.afisha.ru/gorlovka/schedule_cinema/na-segodnya/'],
  ['melitopol-schedule', 'https://www.afisha.ru/melitopol/schedule_cinema/na-segodnya/'],
  ['enakievo-schedule', 'https://www.afisha.ru/enakievo/schedule_cinema/na-segodnya/'],
  ['spb-cinema-list', 'https://www.afisha.ru/spb/cinema/cinema_list/'],
];
for (const [name, url] of targets) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ru-RU,ru;q=0.9' }, signal: AbortSignal.timeout(20000), redirect: 'follow' });
    const t = await r.text();
    console.log(`${name}: ${r.status} len=${t.length} films=${(t.match(/class="oP17O"/g) ?? []).length} cinemas=${(t.match(/data-test="ITEM"/g) ?? []).length} ms=${Date.now() - t0} final=${r.url}`);
  } catch (e) {
    console.log(`${name}: FAIL ${e.message} ms=${Date.now() - t0}`);
  }
}