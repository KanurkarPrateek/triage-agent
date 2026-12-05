import { Queue } from '@forge/events';
import { kvs } from '@forge/kvs';
import { AiError, runAiTriage } from './lib/ai';
import { MAX_CANDIDATES, confidentDuplicates } from './lib/ai-core';
import { loadConfig } from './lib/config';
import { addComment, applyPlan, getRequest, searchCandidates } from './lib/jira';
import { buildPlan, isEmptyPlan, matchRules } from './lib/rules';
import { similarity } from './lib/text';

const resultKey = (issueKey) => `triage:${issueKey}`;
const aiQueue = new Queue({ key: 'ai-triage' });

// A queued AI job that has not reported back within this time is treated as lost.
const AI_PENDING_MAX_MS = 4 * 60 * 1000;

// The keyword pre-filter for the AI is deliberately loose: the AI decides what really matches.
const AI_CANDIDATE_THRESHOLD = 0.08;

/** Rank candidates by similarity. Open requests rank above done ones with the same score. */
export function rankDuplicates(request, candidates, threshold, limit = 5) {
  return candidates
    .map((c) => ({
      key: c.key,
      summary: c.summary,
      description: c.description,
      status: c.status,
      open: c.statusCategory !== 'done',
      created: c.created,
      score: similarity(request, c),
    }))
    .filter((c) => c.score >= threshold)
    .sort((a, b) => b.score - a.score || Number(b.open) - Number(a.open))
    .slice(0, limit);
}

/** Keyword triage: rule routing plus likely duplicates. Cheap, changes nothing. */
export async function analyze(as, issueKey, config, preloaded) {
  const cfg = config || (await loadConfig());
  const request = preloaded || (await getRequest(as, issueKey));
  const plan = buildPlan(matchRules(cfg.rules, request));
  const candidates = await searchCandidates(as, request, { lookbackDays: cfg.settings.lookbackDays });
  const strip = ({ description, ...rest }) => rest;
  const duplicates = rankDuplicates(request, candidates, cfg.settings.threshold).map(strip);
  const aiCandidates = rankDuplicates(request, candidates, AI_CANDIDATE_THRESHOLD, MAX_CANDIDATES);
  return { request, plan, duplicates, aiCandidates, analyzedAt: new Date().toISOString() };
}

/** AI triage on the customer's own key. Returns { ai } or { aiError }; never throws. */
export async function runAi(cfg, analysis) {
  try {
    const ai = await runAiTriage(cfg.ai, analysis.request, analysis.aiCandidates, cfg.rules);
    console.log(
      `AI triaged ${analysis.request.key} with ${ai.model}: ${ai.duplicates.length} duplicate(s), ` +
        `rule ${ai.ruleId || 'none'}, ${ai.usage.input}+${ai.usage.output} tokens`,
    );
    return { ai, aiError: null };
  } catch (e) {
    const code = e instanceof AiError ? e.code : 'unknown';
    console.error(`AI triage failed for ${analysis.request.key} (${code}): ${e.message}`);
    return { ai: null, aiError: { code, message: e.message } };
  }
}

/** Routing the AI suggests when no keyword rule matched. Shown to agents, never auto-applied. */
export function aiPlanFor(cfg, ai) {
  if (!ai?.ruleId) return null;
  const rule = cfg.rules.find((r) => r.id === ai.ruleId);
  if (!rule) return null;
  const plan = buildPlan([{ rule, hits: [], typeHit: false }]);
  plan.reasons = [`${rule.name} (AI: ${ai.ruleReason})`];
  return plan;
}

/** What the panel and Rovo actions show: AI duplicates when the AI ran, keyword ones otherwise. */
export function present(cfg, analysis, saved) {
  const ai = saved?.ai || null;
  const duplicates = ai
    ? confidentDuplicates(ai).map((d) => {
        // Look up the live status: the AI result may be older than the request's current state.
        const c = (analysis.aiCandidates || []).find((x) => x.key === d.key);
        const open = c ? c.open !== false : true;
        return { key: d.key, summary: d.summary, status: c?.status || d.status, open, score: d.confidence, reason: d.reason, source: 'ai' };
      })
    : analysis.duplicates.map((d) => ({ ...d, source: 'keywords' }));
  return {
    request: analysis.request,
    plan: analysis.plan,
    aiPlan: isEmptyPlan(analysis.plan) ? aiPlanFor(cfg, ai) : null,
    duplicates,
    ai,
    aiError: saved?.aiError || null,
    aiPending: Boolean(saved?.aiPending && Date.now() - Date.parse(saved.aiQueuedAt || 0) < AI_PENDING_MAX_MS),
    applied: saved?.applied || false,
  };
}

export async function saveResult(issueKey, patch) {
  const prev = (await kvs.get(resultKey(issueKey))) || {};
  await kvs.set(resultKey(issueKey), { ...prev, ...patch, savedAt: new Date().toISOString() });
}

export async function getSavedResult(issueKey) {
  return kvs.get(resultKey(issueKey));
}

function pct(x) {
  return `${Math.round(x * 100)}%`;
}

function keywordNote(duplicates) {
  const lines = duplicates.map((d) => `• ${d.key} — ${d.summary} (${pct(d.score)} similar, ${d.status})`);
  return `Triage Agent: this request may be a duplicate of:\n${lines.join('\n')}\n\nOpen the Triage panel to merge it.`;
}

function aiNote(ai, aiPlan) {
  const parts = [`Triage Agent (AI): ${ai.summary}`];
  if (ai.priority) parts.push(`Suggested priority: ${ai.priority} — ${ai.priorityReason}`);
  if (aiPlan) parts.push(`Suggested routing: ${aiPlan.reasons[0]}`);
  const dups = confidentDuplicates(ai);
  if (dups.length) {
    parts.push(`Likely duplicate of:\n${dups.map((d) => `• ${d.key} — ${d.summary} (${pct(d.confidence)} confident: ${d.reason})`).join('\n')}`);
  }
  parts.push('A suggested reply is ready in the Triage panel.');
  return parts.join('\n\n');
}

/**
 * Queue an AI run. AI calls can take longer than the ~25 s limit of triggers and UI resolvers,
 * so they run in a queue consumer, which may take up to a few minutes.
 * mode 'create': the run posts the internal note for a new request. mode 'manual': no note.
 */
export async function queueAi(issueKey, mode) {
  await saveResult(issueKey, { aiPending: true, aiQueuedAt: new Date().toISOString() });
  await aiQueue.push({ body: { issueKey, mode } });
}

async function postNote(issueKey, note) {
  try {
    await addComment('app', issueKey, note, false);
  } catch (e) {
    console.error(`internal note failed for ${issueKey}: ${e.message}`);
  }
}

/** Queue consumer: run AI triage for one request and store the result. */
export async function runAiJob({ issueKey, mode }) {
  const cfg = await loadConfig();
  const analysis = await analyze('app', issueKey, cfg);
  const outcome = await runAi(cfg, analysis);
  // A failed re-run keeps the previous good AI result and only records the error.
  await saveResult(issueKey, outcome.ai ? { ...outcome, aiPending: false } : { aiError: outcome.aiError, aiPending: false });
  if (mode === 'create' && cfg.settings.commentDuplicates) {
    // On failure fall back to the keyword note, so agents still hear about duplicates.
    const note = outcome.ai
      ? aiNote(outcome.ai, isEmptyPlan(analysis.plan) ? aiPlanFor(cfg, outcome.ai) : null)
      : analysis.duplicates.length
        ? keywordNote(analysis.duplicates)
        : null;
    if (note) await postNote(issueKey, note);
  }
}

/** Trigger handler for a newly created issue. Only service projects are touched. */
export async function onRequestCreated(event) {
  const issueKey = event?.issue?.key;
  console.log(`trigger ${event?.eventType || 'issue created'} for ${issueKey}`);
  if (!issueKey) return;
  const cfg = await loadConfig();
  if (!cfg.settings.enabled) return console.log('skipped: auto-triage disabled');

  const request = await getRequest('app', issueKey);
  if (request.projectType !== 'service_desk') return console.log(`skipped: ${request.projectKey} is ${request.projectType}`);
  if (cfg.settings.projectKeys.length && !cfg.settings.projectKeys.includes(request.projectKey)) {
    return console.log(`skipped: ${request.projectKey} not in configured projects`);
  }

  const analysis = await analyze('app', issueKey, cfg, request);
  const { plan, duplicates } = analysis;
  const record = { applied: false };

  // Only keyword rules are applied automatically; AI suggestions always wait for a person.
  if (cfg.settings.autoApply && !isEmptyPlan(plan)) {
    try {
      await applyPlan('app', issueKey, plan);
      record.applied = true;
    } catch (e) {
      record.applyError = e.message;
      console.error(`auto-apply failed for ${issueKey}: ${e.message}`);
    }
  }
  await saveResult(issueKey, record);

  const useAi = cfg.ai.enabled && cfg.ai.onCreate;
  if (useAi) {
    await queueAi(issueKey, 'create'); // the AI job posts the note
  } else if (cfg.settings.commentDuplicates && duplicates.length) {
    await postNote(issueKey, keywordNote(duplicates));
  }
  console.log(
    `triaged ${issueKey}: ${duplicates.length} keyword duplicate(s) [${duplicates.map((d) => `${d.key}:${d.score}`).join(', ')}], ` +
      `routing ${isEmptyPlan(plan) ? 'none' : record.applied ? 'applied' : 'suggested'}, ai ${useAi ? 'queued' : 'off'}`,
  );
}
