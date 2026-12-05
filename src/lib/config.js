import { kvs } from '@forge/kvs';
import { sanitizeRules } from './rules';
import { AI_MODELS, DEFAULT_MODEL, DEFAULT_PROVIDER, PROVIDERS } from './ai-core';

const KEY = 'config:v1';

export const DEFAULT_CONFIG = {
  settings: {
    enabled: true, // run triage automatically when a request is created
    autoApply: false, // apply routing automatically (otherwise only suggest it)
    commentDuplicates: true, // leave an internal note when likely duplicates are found
    lookbackDays: 30, // how far back to look for duplicates
    threshold: 0.35, // minimum similarity to call something a likely duplicate
    projectKeys: [], // empty means every service project
  },
  ai: {
    enabled: false, // use the customer's own AI provider key for AI triage
    provider: DEFAULT_PROVIDER, // 'anthropic' or 'openai'
    model: DEFAULT_MODEL, // Claude model, when provider is anthropic
    openaiModel: null, // OpenAI model, chosen from the models the saved key can use
    onCreate: true, // run AI automatically on new requests (otherwise only from the panel)
  },
  rules: [],
  templates: [
    {
      id: 't-received',
      name: 'Acknowledge',
      body: 'Hi {{reporter}},\n\nThanks for reaching out — we have received your request "{{summary}}" ({{key}}) and an agent is looking into it.\n\n{{agent}}',
    },
    {
      id: 't-duplicate',
      name: 'Duplicate of existing request',
      body: 'Hi {{reporter}},\n\nThis looks like the same problem as {{target}}, which we are already working on. We have added you to that request so you will get updates there, and closed this one.\n\n{{agent}}',
    },
    {
      id: 't-resolved',
      name: 'Resolved — please confirm',
      body: 'Hi {{reporter}},\n\nWe believe {{key}} is now fixed. Could you confirm it works on your side? If not, just reply here and we will reopen it.\n\n{{agent}}',
    },
  ],
};

export async function loadConfig() {
  const saved = await kvs.get(KEY);
  if (!saved) return structuredClone(DEFAULT_CONFIG);
  return {
    settings: { ...DEFAULT_CONFIG.settings, ...(saved.settings || {}) },
    ai: { ...DEFAULT_CONFIG.ai, ...(saved.ai || {}) },
    rules: saved.rules || [],
    templates: saved.templates || DEFAULT_CONFIG.templates,
  };
}

export function sanitizeSettings(s = {}) {
  const num = (v, min, max, dflt) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
  };
  const d = DEFAULT_CONFIG.settings;
  return {
    enabled: s.enabled !== false,
    autoApply: s.autoApply === true,
    commentDuplicates: s.commentDuplicates !== false,
    lookbackDays: Math.round(num(s.lookbackDays, 1, 365, d.lookbackDays)),
    threshold: num(s.threshold, 0.1, 0.95, d.threshold),
    projectKeys: (Array.isArray(s.projectKeys) ? s.projectKeys : String(s.projectKeys || '').split(','))
      .map((k) => String(k).trim().toUpperCase())
      .filter(Boolean),
  };
}

export function sanitizeAi(a = {}) {
  return {
    enabled: a.enabled === true,
    provider: PROVIDERS.some((p) => p.id === a.provider) ? a.provider : DEFAULT_PROVIDER,
    model: AI_MODELS.some((m) => m.id === a.model) ? a.model : DEFAULT_MODEL,
    openaiModel: /^[\w.:-]{1,100}$/.test(String(a.openaiModel || '')) ? a.openaiModel : null,
    onCreate: a.onCreate !== false,
  };
}

export function sanitizeTemplates(input) {
  if (!Array.isArray(input)) throw new Error('templates must be an array');
  return input.slice(0, 100).map((t, i) => {
    const name = String(t.name || '').trim();
    const body = String(t.body || '').trim();
    if (!name || !body) throw new Error(`template ${i + 1} needs a name and a body`);
    return { id: String(t.id || `t${Date.now().toString(36)}${i}`), name: name.slice(0, 100), body: body.slice(0, 5000) };
  });
}

export async function saveConfig(next) {
  const cfg = {
    settings: sanitizeSettings(next.settings),
    ai: sanitizeAi(next.ai),
    rules: sanitizeRules(next.rules || []),
    templates: sanitizeTemplates(next.templates || []),
  };
  await kvs.set(KEY, cfg);
  return cfg;
}
