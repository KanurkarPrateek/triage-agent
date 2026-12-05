import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adfToText, jqlString, keywords, renderTemplate, similarity, tokenize } from '../src/lib/text.js';
import { buildPlan, containsPhrase, isEmptyPlan, matchRules, sanitizeRules } from '../src/lib/rules.js';

test('adfToText flattens paragraphs, mentions and breaks', () => {
  const adf = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'VPN is ' }, { type: 'text', text: 'down' }] },
      { type: 'paragraph', content: [{ type: 'mention', attrs: { text: '@Asha' } }, { type: 'hardBreak' }, { type: 'text', text: 'since 9am' }] },
    ],
  };
  assert.equal(adfToText(adf).trim(), 'VPN is down\n@Asha\nsince 9am');
  assert.equal(adfToText(null), '');
  assert.equal(adfToText('plain'), 'plain');
});

test('tokenize drops stopwords, numbers, short words and URLs', () => {
  assert.deepEqual(tokenize('Hi team, I cannot connect to the VPN since 2024 https://x.io/a'), ['connect', 'vpn', 'since']);
});

test('keywords weights the summary over the description', () => {
  const k = keywords('Printer jammed', 'the office printer on floor three keeps jamming paper paper paper', 2);
  assert.deepEqual(k, ['paper', 'printer']);
});

test('similarity ranks a reworded duplicate above an unrelated request', () => {
  const a = { summary: 'Cannot connect to VPN', description: 'GlobalProtect VPN fails with timeout from home' };
  const dup = { summary: 'VPN connect fails', description: 'VPN timeout when working from home' };
  const other = { summary: 'Laptop battery drains fast', description: 'Battery lasts one hour' };
  assert.ok(similarity(a, dup) > 0.35, `dup score ${similarity(a, dup)}`);
  assert.ok(similarity(a, other) < 0.1, `other score ${similarity(a, other)}`);
  assert.equal(similarity({ summary: '', description: '' }, dup), 0);
});

test('jqlString escapes quotes and backslashes', () => {
  assert.equal(jqlString('say "hi" \\o/'), '"say \\"hi\\" \\\\o/"');
});

test('renderTemplate fills known placeholders and keeps unknown ones visible', () => {
  assert.equal(renderTemplate('Hi {{reporter}}, see {{ key }} {{nope}}', { reporter: 'Asha', key: 'HELP-1' }), 'Hi Asha, see HELP-1 {{nope}}');
});

test('containsPhrase matches whole words and phrases only', () => {
  assert.ok(containsPhrase('Remote access is broken', 'remote access'));
  assert.ok(!containsPhrase('the vpnclient crashed', 'vpn'));
  assert.ok(containsPhrase('VPN.', 'vpn'));
  assert.ok(!containsPhrase('anything', ''));
});

const rules = sanitizeRules([
  { name: 'VPN', keywords: 'vpn, remote access', priority: 'Medium', labels: 'network', assigneeAccountId: 'acc-net' },
  { name: 'Outage', keywords: ['down', 'outage'], priority: 'Highest', labels: ['incident'], components: 'Infra' },
  { name: 'Access requests', requestTypes: 'Request access', assigneeAccountId: 'acc-iam' },
  { name: 'Disabled', keywords: 'vpn', enabled: false, priority: 'Lowest' },
]);

test('matchRules finds matching rules, best first, skipping disabled ones', () => {
  const m = matchRules(rules, { summary: 'VPN is down for everyone', description: 'remote access fails' });
  assert.deepEqual(m.map((x) => x.rule.name), ['VPN', 'Outage']);
  assert.deepEqual(m[0].hits, ['vpn', 'remote access']);
});

test('matchRules matches on request type', () => {
  const m = matchRules(rules, { summary: 'Need Figma', description: '', requestType: 'request access' });
  assert.equal(m[0].rule.name, 'Access requests');
  assert.ok(m[0].typeHit);
});

test('buildPlan takes the highest priority, best assignee and unions labels', () => {
  const plan = buildPlan(matchRules(rules, { summary: 'VPN is down', description: '' }));
  assert.equal(plan.priority, 'Highest');
  assert.equal(plan.assigneeAccountId, 'acc-net');
  assert.deepEqual(plan.labels, ['network', 'incident']);
  assert.deepEqual(plan.components, ['Infra']);
  assert.equal(plan.reasons.length, 2);
  assert.ok(isEmptyPlan(buildPlan([])));
});

test('sanitizeRules validates and normalises', () => {
  assert.throws(() => sanitizeRules([{ name: '', keywords: 'x' }]), /needs a name/);
  assert.throws(() => sanitizeRules([{ name: 'x' }]), /at least one keyword/);
  assert.throws(() => sanitizeRules('nope'), /array/);
  const [r] = sanitizeRules([{ name: ' Billing ', keywords: 'Invoice, , Refund', labels: 'billing team' }]);
  assert.deepEqual(r.keywords, ['invoice', 'refund']);
  assert.deepEqual(r.labels, ['billing-team']);
  assert.equal(r.name, 'Billing');
  assert.equal(r.enabled, true);
});
