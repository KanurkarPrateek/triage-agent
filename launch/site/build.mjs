// Builds the public Triage Agent site into dist/.
// Each pages/*.html file is a page body; the first line is an HTML comment with the title:
//   <!-- title: Privacy policy -->
// Values in config.json replace [[KEY]] placeholders. The build stops if any value is empty
// or any placeholder is left, so nothing half-filled gets published.
//
//   node build.mjs            # strict: fails on empty config values
//   node build.mjs --draft    # preview: leaves placeholders visible
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const draft = process.argv.includes('--draft');
const config = JSON.parse(readFileSync(join(here, 'config.json'), 'utf8'));

const empty = Object.entries(config).filter(([k, v]) => !k.startsWith('_') && !String(v).trim());
if (empty.length && !draft) {
  console.error(`Fill these in config.json first: ${empty.map(([k]) => k).join(', ')}`);
  process.exit(1);
}

const NAV = [
  ['index.html', 'Docs'],
  ['privacy.html', 'Privacy'],
  ['security.html', 'Security'],
  ['terms.html', 'Terms'],
  ['support.html', 'Support'],
];

const fill = (s) =>
  s.replace(/\[\[([A-Z_]+)\]\]/g, (m, key) => {
    const v = config[key];
    if (v === undefined) throw new Error(`Unknown placeholder ${m}`);
    return String(v).trim() || (draft ? m : '');
  });

const out = join(here, 'dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(here, 'assets'), join(out, 'assets'), { recursive: true });

for (const file of readdirSync(join(here, 'pages')).filter((f) => f.endsWith('.html'))) {
  const src = readFileSync(join(here, 'pages', file), 'utf8');
  const title = (src.match(/<!--\s*title:\s*(.+?)\s*-->/) || [])[1] || 'Triage Agent';
  const nav = NAV.map(([href, label]) => `<a href="${href}"${href === file ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  const html = fill(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Triage Agent for Jira Service Management</title>
<meta name="description" content="Triage Agent for Jira Service Management by [[PARTNER_NAME]]: duplicate detection, routing rules, one-click merge, reply templates and optional AI triage on your own key.">
<link rel="icon" href="assets/logo.svg">
<link rel="stylesheet" href="assets/site.css">
</head>
<body>
<header class="top"><div class="bar">
  <img src="assets/logo.svg" alt=""><span class="name">Triage Agent</span>
  <nav>${nav}</nav>
</div></header>
${src}
<footer>
  Triage Agent for Jira Service Management · by [[PARTNER_NAME]] ·
  <a href="privacy.html">Privacy</a><a href="dpa.html">DPA</a><a href="security.html">Security</a><a href="terms.html">Terms</a><a href="support.html">Support</a>
  <br>Jira and Jira Service Management are trademarks of Atlassian. This app is not made or endorsed by Atlassian.
</footer>
</body>
</html>
`);
  const left = html.match(/\[\[[A-Z_]+\]\]/g);
  if (left && !draft) throw new Error(`${file}: unfilled ${[...new Set(left)].join(', ')}`);
  writeFileSync(join(out, file), html);
}
console.log(`Built ${out}${draft ? ' (draft: placeholders left in)' : ''}`);
