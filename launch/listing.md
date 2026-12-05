# Marketplace listing copy

Paste these into the listing form at marketplace.atlassian.com/manage/apps/create. Character limits come from Atlassian's "Building your presence on Marketplace" page. That page was last updated in 2020, so trust the form if its limits differ. Run `node check-listing.mjs` to re-count after editing.

## Basics

- **App name** (max 60): Triage Agent for Jira Service Management
- **Payment model:** Free
- **Partner (vendor):** KatyarAiLabs
- **Hosting:** Cloud (Forge)
- **Compatible with:** Jira Service Management Cloud
- **Category:** IT & helpdesk. Second category, if allowed: Workflow & automation.
- **Keywords:** triage, duplicates, merge requests, routing, canned responses, reply templates, service desk, ITSM, AI, Rovo agent, bring your own key

## Tagline (max 130)

Catch duplicate requests, route new ones with your rules, merge in one click. Optional AI triage on your own AI key.

## Summary (max 250)

Triage Agent checks every new service desk request for duplicates, routes it with your own rules, merges duplicates in one click and helps agents reply from templates. Works without AI; add your own Anthropic or OpenAI key for AI triage.

## Highlights (three required)

### 1
- **Title** (max 50): Catch duplicates before agents do
- **Summary** (max 220): Every new request is compared with recent ones. Likely duplicates get an internal note linking the original, and merging moves the reporter and participants over, replies to the customer and closes the copy.
- **Screenshot:** `screenshots/highlight-1-duplicates.png` (1840×900) and `screenshots/highlight-1-duplicates-crop.png` (580×330)
- **Caption** (max 220): The Triage panel lists likely duplicates with a score or AI reason. One click merges them.

### 2
- **Title** (max 50): Route every request with your own rules
- **Summary** (max 220): Admins write simple keyword and request-type rules that set priority, assignee, labels and components. Suggest the routing in the panel, or apply it automatically the moment a request arrives.
- **Screenshot:** `screenshots/highlight-2-routing.png` and `screenshots/highlight-2-routing-crop.png`
- **Caption** (max 220): Routing rules live on one settings page. No scripting or automation rules needed.

### 3
- **Title** (max 50): Reply in seconds from your own templates
- **Summary** (max 220): Admins write reply templates with placeholders for the reporter, request and agent. Agents pick one in the panel, edit it, and send it as a public reply or save it as an internal note.
- **Screenshot:** `screenshots/highlight-3-templates.png` (1840×900) and `screenshots/highlight-3-templates-crop.png` (580×330)
- **Caption** (max 220): Templates fill in the customer's name and request. Optional AI triage on your own key can also draft the reply.

> Later, once AI triage has been recorded with a real key, this highlight can switch to "AI triage on your own key, no Rovo credits" with `screenshots/highlight-3-ai.png`.

## More details (max 1000)

Triage Agent gets Jira Service Management requests to the right place before anyone opens them.

• Duplicate detection: new requests are compared with recent ones in the same project, and likely duplicates get an internal note.
• One-click merge: link the duplicate, move its reporter and participants to the original, reply to the customer and close it.
• Routing rules: keyword and request-type rules set priority, assignee, labels and components, as a suggestion or automatically.
• Reply templates: agents send a template as a public reply or save it as an internal note.
• Rovo agent: ask "Triage this request" or "Is this a duplicate?" in Rovo chat. It asks before changing anything.

AI triage is optional and needs your own Anthropic or OpenAI API key. Everything else works without one. With AI on, request text is sent to the provider you choose; reporter names are not sent.

## Links

- Documentation: https://kanurkarprateek.github.io/triage-agent/index.html
- Privacy policy: https://kanurkarprateek.github.io/triage-agent/privacy.html
- End user agreement: Atlassian Marketplace End User Agreement (choose the standard agreement in the form). Our extra AI terms are at https://kanurkarprateek.github.io/triage-agent/terms.html.
- Data processing agreement: https://kanurkarprateek.github.io/triage-agent/dpa.html
- Security: https://kanurkarprateek.github.io/triage-agent/security.html
- Support: https://kanurkarprateek.github.io/triage-agent/support.html and prateek.kanurkar@katyar.com

## Media

- Logo: `../assets/logo-144.png`
- Banner: `../assets/banner-1120x548.png`
- Video: upload `video/triage-agent-demo-voiceless.mp4` to YouTube (unlisted or public) and paste the link.

## Release (first version)

- **Release summary** (max 80): First release: duplicates, routing rules, merge, templates, BYOK AI triage
- **Release notes** (max 1000): First public release. Duplicate detection with internal notes, keyword and request-type routing rules, one-click merge, reply templates, a Rovo agent, and optional AI triage on your own Anthropic or OpenAI key.
