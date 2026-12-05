// Pure text helpers: no Forge imports, so they can be unit-tested with node:test.

const STOPWORDS = new Set(
  `a about above after again against all am an and any are as at be because been before being below
  between both but by can cannot could did do does doing down during each few for from further had has
  have having he her here hers herself him himself his how i if in into is it its itself just let me more
  most my myself no nor not now of off on once only or other ought our ours ourselves out over own please
  same she should so some such than thank thanks that the their theirs them themselves then there these
  they this those through to too under until up very was we were what when where which while who whom why
  will with would you your yours yourself yourselves hi hello hey regards dear team issue problem help
  need needs get got also still able unable cant dont doesnt isnt wont getting trying tried`
    .split(/\s+/)
    .filter(Boolean),
);

/** Flatten an Atlassian Document Format (ADF) node, a plain string or null into plain text. */
export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join('');
  let out = '';
  if (node.type === 'text' && node.text) out += node.text;
  if (node.type === 'mention' && node.attrs?.text) out += node.attrs.text;
  if (node.type === 'hardBreak') out += '\n';
  if (Array.isArray(node.content)) out += node.content.map(adfToText).join('');
  const blocks = ['paragraph', 'heading', 'listItem', 'codeBlock', 'blockquote', 'tableRow'];
  if (blocks.includes(node.type)) out += '\n';
  return out;
}

/** Lowercased content words, without stopwords, pure numbers or very short tokens. */
export function tokenize(text) {
  if (!text) return [];
  return String(text)
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
}

/** The n most frequent tokens; summary tokens count double. */
export function keywords(summary, description, n = 6) {
  const freq = new Map();
  for (const t of tokenize(summary)) freq.set(t, (freq.get(t) || 0) + 2);
  for (const t of tokenize(description)) freq.set(t, (freq.get(t) || 0) + 1);
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([t]) => t);
}

function jaccard(a, b) {
  const A = new Set(a);
  const B = new Set(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter += 1;
  return inter / (A.size + B.size - inter);
}

/**
 * Similarity in [0, 1] between two requests ({summary, description}).
 * Summaries carry most of the weight, because customers phrase the same problem
 * differently in long descriptions.
 */
export function similarity(a, b) {
  const sa = tokenize(a.summary);
  const sb = tokenize(b.summary);
  const all = (x) => [...tokenize(x.summary), ...tokenize(x.description)];
  const score = 0.65 * jaccard(sa, sb) + 0.35 * jaccard(all(a), all(b));
  return Math.round(score * 100) / 100;
}

/** Quote a value for use inside a JQL string literal. */
export function jqlString(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Fill {{placeholders}}; unknown placeholders are left visible so agents notice them. */
export function renderTemplate(template, vars) {
  return String(template).replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (match, name) =>
    vars[name] != null && vars[name] !== '' ? String(vars[name]) : match,
  );
}

export function truncate(text, max = 1500) {
  const s = String(text || '');
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
