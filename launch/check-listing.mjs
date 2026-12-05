// Counts listing fields in listing.md against Marketplace limits.
import { readFileSync } from 'node:fs';

const md = readFileSync(new URL('./listing.md', import.meta.url), 'utf8');
const section = (h) => (md.split(`## ${h}`)[1] || '').split('\n## ')[0].replace(/^\s*\([^)]*\)\s*/, '').trim();
const field = (label) => [...md.matchAll(new RegExp(`\\*\\*${label}\\*\\*[^:]*:\\s*(.+)`, 'g'))].map((m) => m[1].trim());

const checks = [
  ['App name', field('App name'), 60],
  ['Tagline', [section('Tagline (max 130)')], 130],
  ['Summary', [section('Summary (max 250)')], 250],
  ['Highlight title', field('Title'), 50],
  ['Highlight summary', field('Summary'), 220],
  ['Caption', field('Caption'), 220],
  ['More details', [section('More details (max 1000)')], 1000],
  ['Release summary', field('Release summary'), 80],
  ['Release notes', field('Release notes'), 1000],
];
let bad = 0;
for (const [name, values, max] of checks) {
  for (const v of values) {
    const ok = v.length <= max;
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'OVER'} ${name}: ${v.length}/${max}`);
  }
}
process.exit(bad ? 1 : 0);
