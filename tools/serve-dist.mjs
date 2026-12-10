// Локальный просмотр сайта по HTTP (в file:// live-обновление не работает).
// Аргумент bump — подменять generatedAt в live.json на каждом запросе (тест обновления).
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname } from 'node:path';
import { p } from '../src/lib/paths.mjs';

const PORT = Number(process.env.PORT ?? 8787);
const BUMP = process.argv[2] === 'bump';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = p('dist', path === '/' ? 'index.html' : path.replace(/^\/+/, ''));
  if (!file.startsWith(p('dist')) || !existsSync(file)) {
    res.statusCode = 404;
    res.end('not found');
    return;
  }
  let body = readFileSync(file);
  if (BUMP && path.endsWith('live.json')) {
    const j = JSON.parse(body.toString('utf8'));
    j.generatedAt = new Date().toISOString();
    body = Buffer.from(JSON.stringify(j));
  }
  res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}).listen(PORT, '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${PORT}/ ${BUMP ? '(bump: live.json всегда свежий)' : ''}`);
});