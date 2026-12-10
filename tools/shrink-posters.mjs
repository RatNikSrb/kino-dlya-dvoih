import { createServer } from 'node:http';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { p } from '../src/lib/paths.mjs';

const execFileAsync = promisify(execFile);
const DIR = p('.cache/posters');
const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = p('.cache/posters-small.json');
const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const keys = readdirSync(DIR).filter((f) => f.endsWith('.jpg')).map((f) => f.replace('.jpg', ''))
  .filter((k) => !prev[k]);
if (!keys.length) {
  console.log('новых постеров нет — сжатие не нужно');
  process.exit(0);
}

const page = `<!doctype html><meta charset="utf-8"><pre id="out"></pre><script>
(async()=>{
  const list = await (await fetch('/list.json')).json();
  const out = {};
  const W = 96, H = 138;
  const cv = document.createElement('canvas'); cv.width=W; cv.height=H;
  const ctx = cv.getContext('2d');
  for (const k of list) {
    try {
      const img = new Image();
      img.src = '/img/' + k + '.jpg';
      await new Promise((res, rej) => { img.onload=res; img.onerror=rej; });
      const scale = Math.max(W/img.width, H/img.height);
      const w = img.width*scale, h = img.height*scale;
      ctx.fillStyle='#262236'; ctx.fillRect(0,0,W,H);
      ctx.drawImage(img, (W-w)/2, (H-h)/2, w, h);
      out[k] = cv.toDataURL('image/jpeg', 0.72);
    } catch(e) { out[k] = null; }
  }
  document.getElementById('out').textContent = JSON.stringify(out);
  document.title = 'DONE';
})();
</script>`;

const server = createServer((req, res) => {
  if (req.url === '/list.json') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(keys));
  } else if (req.url.startsWith('/img/')) {
    const k = req.url.slice(5).replace('.jpg', '');
    const f = `${DIR}/${k}.jpg`;
    if (existsSync(f)) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.end(readFileSync(f));
    } else {
      res.statusCode = 404;
      res.end();
    }
  } else {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(page);
  }
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
console.log('server on', port, 'images', keys.length);

try {
  const { stdout } = await execFileAsync(
    EDGE,
    [
      '--headless=new', '--disable-gpu', '--no-sandbox',
      '--virtual-time-budget=60000', '--timeout=60000',
      '--dump-dom', `http://127.0.0.1:${port}/`,
    ],
    { maxBuffer: 64 * 1024 * 1024, timeout: 120000 }
  );
  const m = stdout.match(/<pre id="out">([\s\S]*?)<\/pre>/);
  if (!m) throw new Error('no output in DOM');
  const decoded = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const map = { ...prev, ...JSON.parse(decoded) };
  const good = Object.values(map).filter(Boolean).length;
  const bytes = Object.values(map).reduce((a, v) => a + (v?.length ?? 0), 0);
  writeFileSync(OUT, JSON.stringify(map));
  console.log(`shrunk +${keys.length}, всего ${good}, ${(bytes / 1024 / 1024).toFixed(2)} МБ base64`);
} finally {
  server.close();
}
