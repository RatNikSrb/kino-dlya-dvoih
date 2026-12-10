import { readFileSync } from 'node:fs';

const src = readFileSync(process.argv[2], 'utf8');
const m = src.match(/<pre id="selftest-out">([\s\S]*?)<\/pre>/);
console.log(m ? m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : 'NO SELFTEST OUTPUT');
const t = src.match(/<title>([^<]*)<\/title>/);
console.log('TITLE:', t?.[1]);
