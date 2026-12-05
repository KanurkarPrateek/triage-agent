// Bring-your-own-key AI triage: one structured call per request, on the customer's own
// Anthropic or OpenAI API key. Keys live in Forge secret storage and never reach the browser.
import Anthropic from '@anthropic-ai/sdk';
import { betaJSONSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { kvs } from '@forge/kvs';
import OpenAI from 'openai';
import {
  AI_MODELS,
  DEFAULT_MODEL,
  OUTPUT_SCHEMA,
  PROVIDERS,
  SYSTEM_PROMPT,
  buildUserMessage,
  checkKeyFormat,
  filterOpenAiModels,
  maskKey,
  normalizeAiResult,
  pickDefaultOpenAiModel,
} from './ai-core';

const secretKey = (provider) => `ai:${provider}-key`;
const hintKey = (provider) => `ai:${provider}-key-hint`;
const OPENAI_MODELS_KEY = 'ai:openai-models';

// Forge functions have a hard timeout, so fail fast instead of the SDKs' long defaults.
const CLIENT_OPTS = { timeout: 90_000, maxRetries: 1 };
const MAX_OUTPUT_TOKENS = 4000;

export class AiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function assertProvider(provider) {
  if (!PROVIDERS.some((p) => p.id === provider)) throw new AiError(`Unknown AI provider "${provider}".`, 'provider');
}

/** Which keys are saved, as masked hints, plus the OpenAI models the saved key can use. */
export async function getKeyStatus() {
  const [anthropic, openai, openaiModels] = await Promise.all([
    kvs.get(hintKey('anthropic')),
    kvs.get(hintKey('openai')),
    kvs.get(OPENAI_MODELS_KEY),
  ]);
  return {
    anthropic: { keySet: Boolean(anthropic), keyHint: anthropic || null },
    openai: { keySet: Boolean(openai), keyHint: openai || null },
    openaiModels: openaiModels || [],
  };
}

// ---- Error mapping (typed SDK errors, most specific first) -------------------------------

function describeAnthropic(e) {
  if (e instanceof Anthropic.AuthenticationError) return new AiError('The Anthropic API key was rejected. Check it in Triage Agent settings.', 'auth');
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError('This Anthropic key may not use the selected model.', 'permission');
  if (e instanceof Anthropic.NotFoundError) return new AiError('The selected Claude model is not available for this key.', 'model');
  if (e instanceof Anthropic.RateLimitError) return new AiError('Anthropic rate limit reached. Try again shortly.', 'rate_limit');
  if (e instanceof Anthropic.BadRequestError) return new AiError(`Anthropic rejected the request: ${e.message}`, 'bad_request');
  if (e instanceof Anthropic.APIError && e.status) return new AiError(`Anthropic API error ${e.status}: ${e.message}`, 'api');
  if (e instanceof Anthropic.APIConnectionError) return new AiError('Could not reach the Anthropic API.', 'connection');
  return new AiError(e.message || String(e), 'unknown');
}

function describeOpenAi(e) {
  if (e instanceof OpenAI.AuthenticationError) return new AiError('The OpenAI API key was rejected. Check it in Triage Agent settings.', 'auth');
  if (e instanceof OpenAI.PermissionDeniedError) return new AiError('This OpenAI key may not use the selected model.', 'permission');
  if (e instanceof OpenAI.NotFoundError) return new AiError('The selected OpenAI model is not available for this key.', 'model');
  if (e instanceof OpenAI.RateLimitError) return new AiError('OpenAI rate limit or quota reached. Check your OpenAI billing, or try again shortly.', 'rate_limit');
  if (e instanceof OpenAI.BadRequestError) return new AiError(`OpenAI rejected the request: ${e.message}`, 'bad_request');
  if (e instanceof OpenAI.APIError && e.status) return new AiError(`OpenAI API error ${e.status}: ${e.message}`, 'api');
  if (e instanceof OpenAI.APIConnectionError) return new AiError('Could not reach the OpenAI API.', 'connection');
  return new AiError(e.message || String(e), 'unknown');
}

// ---- Key management --------------------------------------------------------------------

/**
 * Check a key with a free metadata call, then store it as a secret.
 * For OpenAI this also stores the list of chat models the key can use, for the settings dropdown.
 */
export async function saveKey(provider, apiKey, model) {
  assertProvider(provider);
  const key = String(apiKey || '').trim();
  const info = PROVIDERS.find((p) => p.id === provider);
  if (!checkKeyFormat(provider, key)) {
    throw new AiError(`That does not look like an ${info.label} API key (it should start with ${info.keyHint}).`, 'format');
  }
  if (provider === 'anthropic') {
    try {
      await new Anthropic({ apiKey: key, ...CLIENT_OPTS }).models.retrieve(model || DEFAULT_MODEL);
    } catch (e) {
      throw describeAnthropic(e);
    }
  } else {
    let ids = [];
    try {
      for await (const m of new OpenAI({ apiKey: key, ...CLIENT_OPTS }).models.list()) ids.push(m.id);
    } catch (e) {
      throw describeOpenAi(e);
    }
    ids = filterOpenAiModels(ids);
    if (ids.length === 0) throw new AiError('This OpenAI key has no chat models available.', 'model');
    await kvs.set(OPENAI_MODELS_KEY, ids);
  }
  await kvs.setSecret(secretKey(provider), key);
  await kvs.set(hintKey(provider), maskKey(key));
  return getKeyStatus();
}

export async function deleteKey(provider) {
  assertProvider(provider);
  await kvs.deleteSecret(secretKey(provider));
  await kvs.delete(hintKey(provider));
  if (provider === 'openai') await kvs.delete(OPENAI_MODELS_KEY);
  return getKeyStatus();
}

/** The model a run will use for the given settings, falling back to a sensible default. */
export async function resolveModel(aiSettings) {
  if (aiSettings.provider === 'openai') {
    const available = (await kvs.get(OPENAI_MODELS_KEY)) || [];
    if (aiSettings.openaiModel && available.includes(aiSettings.openaiModel)) return aiSettings.openaiModel;
    const fallback = pickDefaultOpenAiModel(available);
    if (!fallback) throw new AiError('No OpenAI model available. Save the OpenAI key again in Triage Agent settings.', 'model');
    return fallback;
  }
  return AI_MODELS.some((m) => m.id === aiSettings.model) ? aiSettings.model : DEFAULT_MODEL;
}

// ---- Provider calls --------------------------------------------------------------------

// Server-side refusal fallback is offered on Opus and Sonnet; Haiku has none.
const ANTHROPIC_FALLBACK = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);
const ANTHROPIC_FORMAT = betaJSONSchemaOutputFormat(OUTPUT_SCHEMA);

async function callAnthropic(apiKey, model, userMessage) {
  const params = {
    model,
    max_tokens: MAX_OUTPUT_TOKENS,
    // Triage is a short classification-and-drafting task, so low effort keeps it quick and cheap.
    output_config: { effort: 'low', format: ANTHROPIC_FORMAT },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage }],
  };
  if (ANTHROPIC_FALLBACK.has(model)) {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  let response;
  try {
    response = await new Anthropic({ apiKey, ...CLIENT_OPTS }).beta.messages.parse(params);
  } catch (e) {
    throw describeAnthropic(e);
  }
  if (response.stop_reason === 'refusal') throw new AiError('The model declined to triage this request.', 'refusal');
  if (response.stop_reason === 'max_tokens' || !response.parsed_output) throw new AiError('The AI response was incomplete. Try again.', 'incomplete');
  return {
    parsed: response.parsed_output,
    model: response.model,
    usage: {
      input: response.usage?.input_tokens ?? 0,
      output: response.usage?.output_tokens ?? 0,
      cacheRead: response.usage?.cache_read_input_tokens ?? 0,
    },
  };
}

async function callOpenAi(apiKey, model, userMessage) {
  const client = new OpenAI({ apiKey, ...CLIENT_OPTS });
  const params = {
    model,
    max_completion_tokens: MAX_OUTPUT_TOKENS,
    reasoning_effort: 'low',
    response_format: { type: 'json_schema', json_schema: { name: 'triage', strict: true, schema: OUTPUT_SCHEMA } },
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userMessage },
    ],
  };
  let completion;
  try {
    completion = await client.chat.completions.create(params);
  } catch (e) {
    // Non-reasoning models reject reasoning_effort: retry once without it.
    if (e instanceof OpenAI.BadRequestError && e.param === 'reasoning_effort') {
      const { reasoning_effort: _unused, ...rest } = params;
      try {
        completion = await client.chat.completions.create(rest);
      } catch (e2) {
        throw describeOpenAi(e2);
      }
    } else {
      throw describeOpenAi(e);
    }
  }
  const choice = completion.choices?.[0];
  if (choice?.message?.refusal) throw new AiError('The model declined to triage this request.', 'refusal');
  if (choice?.finish_reason === 'length') throw new AiError('The AI response was incomplete. Try again.', 'incomplete');
  if (choice?.finish_reason === 'content_filter') throw new AiError('OpenAI content filter blocked the response.', 'refusal');
  let parsed;
  try {
    parsed = JSON.parse(choice?.message?.content || '');
  } catch {
    throw new AiError('The AI response was not valid JSON. Try again.', 'incomplete');
  }
  return {
    parsed,
    model: completion.model,
    usage: {
      input: completion.usage?.prompt_tokens ?? 0,
      output: completion.usage?.completion_tokens ?? 0,
      cacheRead: completion.usage?.prompt_tokens_details?.cached_tokens ?? 0,
    },
  };
}

/**
 * Run AI triage for one request with the configured provider. Returns the normalised result
 * plus provider, model and token usage, or throws AiError. This changes nothing in Jira.
 */
export async function runAiTriage(aiSettings, request, candidates, rules) {
  const provider = aiSettings.provider || 'anthropic';
  assertProvider(provider);
  const apiKey = await kvs.getSecret(secretKey(provider));
  if (!apiKey) throw new AiError(`No ${PROVIDERS.find((p) => p.id === provider).label} API key saved yet.`, 'no_key');
  const model = await resolveModel(aiSettings);
  const userMessage = buildUserMessage(request, candidates, rules);
  const out = provider === 'openai' ? await callOpenAi(apiKey, model, userMessage) : await callAnthropic(apiKey, model, userMessage);
  return {
    ...normalizeAiResult(out.parsed, candidates, rules),
    provider,
    model: out.model,
    usage: out.usage,
    ranAt: new Date().toISOString(),
  };
}
