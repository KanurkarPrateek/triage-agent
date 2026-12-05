import Resolver from '@forge/resolver';
import { deleteKey, getKeyStatus, saveKey } from './lib/ai';
import { AI_MODELS, PROVIDERS } from './lib/ai-core';
import { loadConfig, saveConfig } from './lib/config';
import { addComment, applyPlan, getMyself, getRequest, isJiraAdmin, mergeRequests } from './lib/jira';
import { renderTemplate } from './lib/text';
import { analyze, getSavedResult, present, queueAi, saveResult } from './triage';

const resolver = new Resolver();

const AI_DRAFT_ID = 'ai-draft';
const issueKeyOf = (req) => req.payload?.issueKey || req.context?.extension?.issue?.key;

async function requireAdmin() {
  if (!(await isJiraAdmin())) throw new Error('Only Jira administrators can change Triage Agent settings');
}

async function panelData(issueKey, cfg) {
  // Keyword triage is re-run on every open (cheap). AI results come from storage: the AI only runs
  // on request creation or when an agent asks, because every call costs the customer money.
  const [analysis, saved, key] = await Promise.all([analyze('user', issueKey, cfg), getSavedResult(issueKey), getKeyStatus()]);
  const view = present(cfg, analysis, saved);
  const templates = cfg.templates.map(({ id, name }) => ({ id, name }));
  if (view.ai?.draftReply) templates.unshift({ id: AI_DRAFT_ID, name: '✨ AI suggested reply' });
  return { ...view, templates, aiAvailable: cfg.ai.enabled && Boolean(key[cfg.ai.provider]?.keySet) };
}

// ---- Issue view panel ----------------------------------------------------------------

resolver.define('getTriage', async (req) => panelData(issueKeyOf(req), await loadConfig()));

resolver.define('runAi', async (req) => {
  const issueKey = issueKeyOf(req);
  const cfg = await loadConfig();
  if (!cfg.ai.enabled) throw new Error('AI triage is turned off. A Jira admin can turn it on in Triage Agent settings.');
  if (!(await getKeyStatus())[cfg.ai.provider]?.keySet) {
    const label = PROVIDERS.find((p) => p.id === cfg.ai.provider)?.label || cfg.ai.provider;
    throw new Error(`No ${label} API key saved yet. A Jira admin can add one in Triage Agent settings.`);
  }
  await queueAi(issueKey, 'manual');
  return panelData(issueKey, cfg);
});

resolver.define('applyRouting', async (req) => {
  const issueKey = issueKeyOf(req);
  const cfg = await loadConfig();
  const view = present(cfg, await analyze('user', issueKey, cfg), await getSavedResult(issueKey));
  const plan = req.payload?.useAi ? view.aiPlan : view.plan;
  if (!plan) throw new Error('There is no routing to apply.');
  const withPriority = req.payload?.useAi && view.ai?.priority && !plan.priority ? { ...plan, priority: view.ai.priority } : plan;
  await applyPlan('user', issueKey, withPriority);
  await saveResult(issueKey, { applied: true });
  return { ok: true, plan: withPriority };
});

resolver.define('merge', async (req) => {
  const { targetKey, closeSource = true, notifyCustomer = true } = req.payload;
  return mergeRequests('user', issueKeyOf(req), targetKey, { closeSource, notifyCustomer });
});

resolver.define('previewReply', async (req) => {
  const issueKey = issueKeyOf(req);
  const { templateId, target } = req.payload;
  if (templateId === AI_DRAFT_ID) {
    const saved = await getSavedResult(issueKey);
    if (!saved?.ai?.draftReply) throw new Error('No AI reply for this request yet.');
    return { body: saved.ai.draftReply };
  }
  const cfg = await loadConfig();
  const template = cfg.templates.find((t) => t.id === templateId);
  if (!template) throw new Error('Template not found');
  const [request, me] = await Promise.all([getRequest('user', issueKey), getMyself()]);
  return {
    body: renderTemplate(template.body, {
      reporter: request.reporter?.name?.split(' ')[0] || 'there',
      summary: request.summary,
      key: request.key,
      status: request.status,
      agent: me.displayName,
      target: target || '',
    }),
  };
});

resolver.define('sendReply', async (req) => {
  const { body, isPublic = true } = req.payload;
  if (!String(body || '').trim()) throw new Error('Reply is empty');
  await addComment('user', issueKeyOf(req), String(body), isPublic);
  return { ok: true };
});

// ---- Admin page ----------------------------------------------------------------------

resolver.define('getConfig', async () => {
  await requireAdmin();
  const [cfg, key] = await Promise.all([loadConfig(), getKeyStatus()]);
  return { ...cfg, aiKeys: key, aiModels: AI_MODELS, aiProviders: PROVIDERS };
});

resolver.define('saveConfig', async (req) => {
  await requireAdmin();
  return saveConfig(req.payload.config);
});

resolver.define('saveAiKey', async (req) => {
  await requireAdmin();
  return saveKey(req.payload.provider, req.payload.apiKey, req.payload.model);
});

resolver.define('deleteAiKey', async (req) => {
  await requireAdmin();
  return deleteKey(req.payload.provider);
});

export const handler = resolver.getDefinitions();
