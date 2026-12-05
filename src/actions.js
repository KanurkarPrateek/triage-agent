// Rovo agent actions. Each one receives { ...inputs, context } and returns plain data;
// Rovo turns it into the agent's answer. All Jira calls run as the user talking to the agent,
// so the agent can never do more than that user could do by hand.
import { loadConfig } from './lib/config';
import { addComment, applyPlan, getRequest, mergeRequests } from './lib/jira';
import { isEmptyPlan } from './lib/rules';
import { truncate } from './lib/text';
import { analyze, getSavedResult, present, saveResult } from './triage';

const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

function resolveKey(payload, field = 'issueKey') {
  const key = String(payload?.[field] || payload?.context?.jira?.issueKey || '').trim().toUpperCase();
  if (!KEY_RE.test(key)) {
    throw new Error(`I need a request key like HELP-123 (got "${key || 'nothing'}"). Open the request or name it.`);
  }
  return key;
}

/** Rovo shows errors poorly, so every action returns { error } instead of throwing. */
const safe = (fn) => async (payload) => {
  try {
    return await fn(payload);
  } catch (e) {
    // Log the message only: error objects can carry request bodies with customer text.
    console.error(`action failed: ${e?.message || e}`);
    return { error: e.message };
  }
};

export const getRequestAction = safe(async (payload) => {
  const r = await getRequest('user', resolveKey(payload));
  return { ...r, description: truncate(r.description, 3000) };
});

async function view(issueKey) {
  const cfg = await loadConfig();
  const [analysis, saved] = await Promise.all([analyze('user', issueKey, cfg), getSavedResult(issueKey)]);
  return present(cfg, analysis, saved);
}

export const findSimilarAction = safe(async (payload) => {
  const { duplicates, request, ai } = await view(resolveKey(payload));
  return {
    request: { key: request.key, summary: request.summary },
    likelyDuplicates: duplicates,
    aiSummary: ai?.summary || null,
    note: !duplicates.length
      ? 'No likely duplicates found.'
      : ai
        ? 'Scores are AI confidence from 0 to 1, each with a reason. Read both requests before merging.'
        : 'Scores are word-overlap similarity from 0 to 1. Read both requests before merging.',
  };
});

export const suggestRoutingAction = safe(async (payload) => {
  const { plan, aiPlan, ai, request } = await view(resolveKey(payload));
  const cfg = await loadConfig();
  return {
    request: { key: request.key, summary: request.summary, priority: request.priority, assignee: request.assignee, labels: request.labels },
    plan,
    matchedAnyRule: !isEmptyPlan(plan),
    aiSuggestedPlan: aiPlan,
    aiSuggestedPriority: ai?.priority ? { priority: ai.priority, reason: ai.priorityReason } : null,
    rulesConfigured: cfg.rules.length,
  };
});

export const applyRoutingAction = safe(async (payload) => {
  const issueKey = resolveKey(payload);
  const { plan, aiPlan } = await view(issueKey);
  const chosen = !isEmptyPlan(plan) ? plan : aiPlan;
  if (!chosen) return { applied: false, reason: 'No routing rule matched this request, and there is no AI suggestion.' };
  await applyPlan('user', issueKey, chosen);
  await saveResult(issueKey, { applied: true });
  return { applied: true, plan: chosen, source: chosen === plan ? 'keyword rules' : 'AI suggestion' };
});

export const mergeAction = safe(async (payload) =>
  mergeRequests('user', resolveKey(payload, 'sourceKey'), resolveKey({ issueKey: payload.targetKey }), {
    closeSource: payload.closeSource !== false,
    notifyCustomer: payload.notifyCustomer !== false,
    customerMessage: payload.customerMessage ? truncate(String(payload.customerMessage), 2000) : undefined,
  }),
);

export const addInternalNoteAction = safe(async (payload) => {
  // Rovo action inputs are untrusted: cap the size of what the agent can write into Jira.
  const body = truncate(String(payload.body || '').trim(), 5000);
  if (!body) return { error: 'The note is empty.' };
  const issueKey = resolveKey(payload);
  await addComment('user', issueKey, `${body}\n\n— drafted by Triage Agent`, false);
  return { added: true, issueKey, visibility: 'internal (agents only)' };
});

export const listTemplatesAction = safe(async () => {
  const cfg = await loadConfig();
  return { templates: cfg.templates };
});
