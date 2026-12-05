// Thin wrappers over the Jira and Jira Service Management REST APIs.
// Every function takes `as`: 'app' (triggers, background work) or 'user' (UI and Rovo actions,
// so Jira's permission checks apply to the person who clicked or asked).
import api, { route } from '@forge/api';
import { adfToText, jqlString, keywords } from './text';

function client(as) {
  return as === 'app' ? api.asApp() : api.asUser();
}

async function call(as, r, options = {}) {
  const res = await client(as).requestJira(r, {
    ...options,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`Jira ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  // Some endpoints (issueLink 201, transitions 204) answer with an empty body.
  const body = await res.text();
  return body ? JSON.parse(body) : null;
}

const ISSUE_FIELDS = 'summary,description,status,priority,labels,components,assignee,reporter,project,created,issuetype';

/** A request in the compact shape the rest of the app uses. */
export function toRequest(issue) {
  const f = issue.fields || {};
  return {
    key: issue.key,
    id: issue.id,
    summary: f.summary || '',
    description: adfToText(f.description).trim(),
    status: f.status?.name || null,
    statusCategory: f.status?.statusCategory?.key || null,
    priority: f.priority?.name || null,
    labels: f.labels || [],
    components: (f.components || []).map((c) => c.name),
    assignee: f.assignee ? { accountId: f.assignee.accountId, name: f.assignee.displayName } : null,
    reporter: f.reporter ? { accountId: f.reporter.accountId, name: f.reporter.displayName } : null,
    projectKey: f.project?.key || null,
    projectType: f.project?.projectTypeKey || null,
    created: f.created || null,
  };
}

export async function getRequest(as, issueKey) {
  const issue = await call(as, route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`);
  const request = toRequest(issue);
  // Request type only exists for service project issues; failure here is not fatal.
  if (request.projectType === 'service_desk') {
    try {
      const sd = await call(as, route`/rest/servicedeskapi/request/${issueKey}?expand=requestType`);
      request.requestType = sd.requestType?.name || null;
    } catch {
      request.requestType = null;
    }
  }
  return request;
}

/**
 * Candidate duplicates: open requests in the same project from the lookback window that share
 * keywords. Jira's text search does the recall and the caller ranks the results by similarity.
 */
export async function searchCandidates(as, request, { lookbackDays = 30, max = 50 } = {}) {
  const words = keywords(request.summary, request.description, 6);
  if (words.length === 0) return [];
  // One `text ~` clause per keyword, OR-ed: `text ~ "a b c"` requires every word, which misses
  // reworded duplicates. Similarity ranking afterwards filters out the extra noise.
  const anyWord = words.map((w) => `text ~ ${jqlString(w)}`).join(' OR ');
  const jql = [
    `project = ${jqlString(request.projectKey)}`,
    `key != ${jqlString(request.key)}`,
    `created >= -${Number(lookbackDays)}d`,
    `(${anyWord})`,
  ].join(' AND ') + ' ORDER BY created DESC';
  const body = { jql, maxResults: max, fields: ISSUE_FIELDS.split(',') };
  const data = await call(as, route`/rest/api/3/search/jql`, { method: 'POST', body: JSON.stringify(body) });
  return (data.issues || []).map(toRequest);
}

/** Apply a routing plan. Labels and components are added, never removed. */
export async function applyPlan(as, issueKey, plan) {
  const update = {};
  const fields = {};
  if (plan.labels?.length) update.labels = plan.labels.map((l) => ({ add: l }));
  if (plan.components?.length) update.components = plan.components.map((name) => ({ add: { name } }));
  if (plan.priority) fields.priority = { name: plan.priority };
  if (Object.keys(update).length || Object.keys(fields).length) {
    await call(as, route`/rest/api/3/issue/${issueKey}`, {
      method: 'PUT',
      body: JSON.stringify({ fields, update }),
    });
  }
  if (plan.assigneeAccountId) {
    await call(as, route`/rest/api/3/issue/${issueKey}/assignee`, {
      method: 'PUT',
      body: JSON.stringify({ accountId: plan.assigneeAccountId }),
    });
  }
}

/** Service desk comment. public=false is an internal note that only agents see. */
export async function addComment(as, issueKey, body, isPublic) {
  return call(as, route`/rest/servicedeskapi/request/${issueKey}/comment`, {
    method: 'POST',
    body: JSON.stringify({ body, public: Boolean(isPublic) }),
  });
}

async function getParticipants(as, issueKey) {
  const data = await call(as, route`/rest/servicedeskapi/request/${issueKey}/participant?limit=50`);
  return (data.values || []).map((p) => p.accountId);
}

async function addParticipants(as, issueKey, accountIds) {
  if (accountIds.length === 0) return;
  await call(as, route`/rest/servicedeskapi/request/${issueKey}/participant`, {
    method: 'POST',
    body: JSON.stringify({ accountIds }),
  });
}

/** Moves the issue to a "done" status, using the Duplicate resolution if the screen asks for one. */
async function closeAsDuplicate(as, issueKey) {
  const data = await call(as, route`/rest/api/3/issue/${issueKey}/transitions`);
  const done = (data.transitions || []).find((t) => t.to?.statusCategory?.key === 'done');
  if (!done) return false;
  try {
    await call(as, route`/rest/api/3/issue/${issueKey}/transitions`, {
      method: 'POST',
      body: JSON.stringify({ transition: { id: done.id }, fields: { resolution: { name: 'Duplicate' } } }),
    });
  } catch {
    // No resolution field on the transition screen, or no "Duplicate" resolution: plain transition.
    await call(as, route`/rest/api/3/issue/${issueKey}/transitions`, {
      method: 'POST',
      body: JSON.stringify({ transition: { id: done.id } }),
    });
  }
  return true;
}

/**
 * Merge `sourceKey` into `targetKey`:
 * 1. link the source as a duplicate of the target
 * 2. add the source's reporter and participants to the target, so they keep getting updates
 * 3. leave an internal note on the target and (optionally) a public reply on the source
 * 4. (optionally) close the source
 * Returns a list of steps with their outcome. A failed optional step does not undo earlier ones.
 */
export async function mergeRequests(as, sourceKey, targetKey, opts = {}) {
  const { closeSource = true, notifyCustomer = true, customerMessage } = opts;
  if (sourceKey === targetKey) throw new Error('Cannot merge a request into itself');
  const [source, target] = await Promise.all([getRequest(as, sourceKey), getRequest(as, targetKey)]);
  if (source.projectKey !== target.projectKey) throw new Error('Both requests must be in the same service project');
  const steps = [];
  const step = async (name, fn) => {
    try {
      const r = await fn();
      steps.push({ step: name, ok: r !== false });
    } catch (e) {
      steps.push({ step: name, ok: false, error: e.message });
    }
  };

  // For link type "Duplicate", inwardIssue reads as "<inward> duplicates <outward>".
  await call(as, route`/rest/api/3/issueLink`, {
    method: 'POST',
    body: JSON.stringify({ type: { name: 'Duplicate' }, inwardIssue: { key: sourceKey }, outwardIssue: { key: targetKey } }),
  });
  steps.push({ step: 'linked as duplicate', ok: true });

  await step('moved participants', async () => {
    const people = new Set(await getParticipants(as, sourceKey).catch(() => []));
    if (source.reporter?.accountId) people.add(source.reporter.accountId);
    const already = new Set(await getParticipants(as, targetKey).catch(() => []));
    if (target.reporter?.accountId) already.add(target.reporter.accountId);
    await addParticipants(as, targetKey, [...people].filter((id) => !already.has(id)));
  });

  await step('noted on target', () =>
    addComment(as, targetKey, `Merged ${sourceKey} ("${source.summary}") into this request. Its reporter and participants were added here.`, false),
  );

  if (notifyCustomer) {
    const msg =
      customerMessage ||
      `This looks like the same problem as ${targetKey}, which we are already working on. We've added you to that request so you'll get updates there, and closed this one.`;
    await step('told the customer', () => addComment(as, sourceKey, msg, true));
  }
  if (closeSource) await step('closed source', () => closeAsDuplicate(as, sourceKey));
  return { source: sourceKey, target: targetKey, steps };
}

/** True when the calling user is a Jira administrator. */
export async function isJiraAdmin() {
  const data = await call('user', route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  return Boolean(data.permissions?.ADMINISTER?.havePermission);
}

export async function getMyself() {
  return call('user', route`/rest/api/3/myself`);
}
