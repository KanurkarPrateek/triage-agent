# Notes for the Atlassian reviewer

Paste into the submission form where it asks for scopes, remote hosts and anything reviewers should know.

## What the app does

Triage Agent triages new Jira Service Management requests. It finds likely duplicates, applies admin-written routing rules, merges duplicates, offers reply templates and includes a Rovo agent. Optional AI triage uses the customer's own Anthropic or OpenAI API key.

**It is useful without any third-party account.** Duplicate detection, routing, merge, templates and the Rovo agent all work with no key. AI triage is off by default, and the listing and admin page say plainly that it needs the customer's own Anthropic or OpenAI account. This addresses the approval guideline that a free app with a third-party dependency must be useful "as is" and must make the dependency clear.

## Scopes and why each is needed

| Scope | Why |
|---|---|
| `read:jira-work` | Read the new request and search recent requests for duplicates (JQL `/rest/api/3/search/jql`). Read transitions. |
| `write:jira-work` | Apply routing (priority, assignee, labels, components), add "Duplicate" issue links, and transition a merged duplicate to closed. |
| `read:jira-user` | Check that the caller is a Jira admin before showing or saving settings, and read the current user for template placeholders. |
| `read:servicedesk-request` | Read request type and participants. |
| `write:servicedesk-request` | Add internal notes and public replies, and add participants when merging. |
| `storage:app` | Store settings, rules, templates and per-request triage results. Store the customer's AI key in Forge secret storage. |

## Remote hosts

| Host | When | Data sent | Why |
|---|---|---|---|
| `https://api.anthropic.com` | Only if an admin enables AI triage with an Anthropic key | Request summary, description (≤ 6,000 chars), request type, routing-rule names and keywords, ≤ 10 related requests (key, summary, status, ≤ 600 chars) | AI summary, priority, duplicate reasons and draft reply |
| `https://api.openai.com` | Only if an admin enables AI triage with an OpenAI key | Same | Same |

No reporter names, emails or account IDs are sent. The key is stored with `kvs.setSecret` and never reaches the frontend.

## Rovo security requirements (13, 13.1, 14)

- **13 (untrusted inputs):** every action validates the request key against `^[A-Z][A-Z0-9_]+-\d+$` and caps free-text inputs (note ≤ 5,000 characters, customer message ≤ 2,000). All Jira calls run `asUser()`, so permissions are the invoking user's.
- **13.1 (admin actions):** no Rovo action performs admin-level operations. Settings changes are only possible from the admin page, whose resolver checks Jira admin rights on the server.
- **14 (actionVerb):** read-only actions use `GET` (get-request, find-similar-requests, suggest-routing, list-reply-templates). Changes use `UPDATE` (apply-routing, merge-requests) or `CREATE` (add-internal-note).

## Test instructions

1. Install on a JSM site. Open **Jira settings → Apps → Triage Agent settings**, add a rule with keyword `vpn` and priority High, and save.
2. Create a request "VPN not connecting", then a second one, "Cannot connect to VPN from home".
3. The second request gets an internal note naming the first. Open it: the **Triage** panel shows routing (High), the duplicate and a **Merge** button.
4. Optional: AI triage needs an Anthropic or OpenAI key. We can provide a test key on request.

## Security

- No known critical or high vulnerabilities in production dependencies (`npm audit --omit=dev`). Two moderate advisories (glob, minimatch) sit in Atlassian's own `@forge/manifest` build tooling.
- One inherited high-severity XSS advisory in `prosemirror-view` (pulled in by `@forge/react`/`@forge/bridge`) is resolved with an npm override to 1.44.1.
