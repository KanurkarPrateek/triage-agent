// Routing rules engine. Pure functions: no Forge imports.
//
// A rule looks like:
// {
//   id: 'r1', name: 'VPN problems', enabled: true,
//   keywords: ['vpn', 'remote access', 'globalprotect'],   // any match triggers the rule
//   requestTypes: ['Get IT help'],                          // optional: also match on request type name
//   priority: 'High',                                       // optional: priority name
//   labels: ['network'],                                    // optional
//   components: ['Network'],                                // optional: component names
//   assigneeAccountId: '5b10…',                             // optional
// }

const PRIORITY_RANK = { highest: 5, high: 4, medium: 3, low: 2, lowest: 1 };

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Case-insensitive whole-word / whole-phrase test. */
export function containsPhrase(text, phrase) {
  const p = String(phrase || '').trim();
  if (!p) return false;
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(p.toLowerCase())}($|[^a-z0-9])`);
  return re.test(String(text || '').toLowerCase());
}

/** Rules that match a request, best first. Each result carries the keywords that hit. */
export function matchRules(rules, request) {
  const text = `${request.summary || ''}\n${request.description || ''}`;
  const results = [];
  for (const rule of rules || []) {
    if (rule.enabled === false) continue;
    const hits = (rule.keywords || []).filter((k) => containsPhrase(text, k));
    const typeHit =
      request.requestType &&
      (rule.requestTypes || []).some((t) => t.toLowerCase() === request.requestType.toLowerCase());
    if (hits.length === 0 && !typeHit) continue;
    // Summary hits are a stronger signal than description hits.
    const summaryHits = hits.filter((k) => containsPhrase(request.summary, k)).length;
    const score = hits.length + summaryHits + (typeHit ? 2 : 0);
    results.push({ rule, hits, typeHit: Boolean(typeHit), score });
  }
  return results.sort((a, b) => b.score - a.score);
}

/**
 * Combine matched rules into one routing plan.
 * - priority: the highest priority of any matched rule (being cautious beats under-prioritising)
 * - assignee: from the best-scoring rule that names one
 * - labels / components: union across matched rules
 */
export function buildPlan(matches) {
  const plan = { priority: null, assigneeAccountId: null, labels: [], components: [], reasons: [] };
  for (const { rule, hits, typeHit } of matches) {
    if (rule.priority) {
      const cur = PRIORITY_RANK[String(plan.priority || '').toLowerCase()] || 0;
      const next = PRIORITY_RANK[String(rule.priority).toLowerCase()] || 0;
      if (!plan.priority || next > cur) plan.priority = rule.priority;
    }
    if (!plan.assigneeAccountId && rule.assigneeAccountId) plan.assigneeAccountId = rule.assigneeAccountId;
    for (const l of rule.labels || []) if (!plan.labels.includes(l)) plan.labels.push(l);
    for (const c of rule.components || []) if (!plan.components.includes(c)) plan.components.push(c);
    const why = [...hits.map((h) => `"${h}"`), ...(typeHit ? ['request type'] : [])].join(', ');
    plan.reasons.push(`${rule.name} (matched ${why})`);
  }
  return plan;
}

export function isEmptyPlan(plan) {
  return !plan.priority && !plan.assigneeAccountId && plan.labels.length === 0 && plan.components.length === 0;
}

/** Normalise and validate rules coming from the admin UI or a Rovo action. Throws on bad input. */
export function sanitizeRules(input) {
  if (!Array.isArray(input)) throw new Error('rules must be an array');
  if (input.length > 200) throw new Error('at most 200 rules');
  const list = (v) =>
    (Array.isArray(v) ? v : String(v || '').split(','))
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 50);
  return input.map((r, i) => {
    const name = String(r.name || '').trim();
    if (!name) throw new Error(`rule ${i + 1} needs a name`);
    const rule = {
      id: String(r.id || `r${Date.now().toString(36)}${i}`),
      name: name.slice(0, 100),
      enabled: r.enabled !== false,
      keywords: list(r.keywords).map((k) => k.toLowerCase()),
      requestTypes: list(r.requestTypes),
      priority: r.priority ? String(r.priority).trim() : null,
      labels: list(r.labels).map((l) => l.replace(/\s+/g, '-')),
      components: list(r.components),
      assigneeAccountId: r.assigneeAccountId ? String(r.assigneeAccountId).trim() : null,
    };
    if (rule.keywords.length === 0 && rule.requestTypes.length === 0) {
      throw new Error(`rule "${rule.name}" needs at least one keyword or request type`);
    }
    return rule;
  });
}
