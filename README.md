# Triage Agent for Jira Service Management

**Atlassian Marketplace:** [Triage Agent for JSM](https://marketplace.atlassian.com/search?query=Triage%20Agent%20for%20JSM) by KatyarAiLabs, free. **Demo video:** https://youtu.be/R_L8i5-u1Z0. *Listing under review: this link searches the Marketplace until the listing is approved, then it will point straight to it.*

A Forge app that gets new service desk requests to the right place:

- **Finds likely duplicates.** Every new request is compared with recent requests in the same project. If it looks like a duplicate, an internal note names the original.
- **Routes from your rules.** Admins write simple keyword or request-type rules that set priority, assignee, labels and components. The app either suggests the routing or applies it automatically.
- **One-click merge.** Merging links the duplicate to the original, moves the reporter and participants to the original, replies to the customer, and closes the duplicate as "Duplicate".
- **Reply templates.** Agents pick a template, edit it, and send it as a public reply or save it as an internal note.
- **AI triage on your own key (optional).** An admin picks Anthropic (Claude) or OpenAI and saves their own API key. Each new request then gets a short summary, a suggested priority, a suggested routing rule when no keyword rule matched, duplicate checks with a one-line reason each (so differently worded duplicates are caught), and a drafted first reply. No Rovo credits are used; the customer pays their AI provider directly. The AI only suggests: it never changes a request itself.
- **Rovo agent.** Agents can ask "Triage this request", "Is this a duplicate?" or "Draft a reply to the customer". The agent always asks before changing anything, and drafts are saved as internal notes only.

Without AI, the automatic triage uses keyword search plus similarity scoring and costs nothing per request.

**Runs on Atlassian:** the app is no longer eligible since AI triage was added. `forge eligibility` reports "App is egressing data", even while AI is switched off, because the manifest declares api.anthropic.com and api.openai.com. To keep the badge, ship a separate edition without the AI permission, or switch to Atlassian's own LLM API.

### How AI triage works
- **Where it runs:** AI calls can take longer than the ~25 s limit for triggers and panel calls, so they run as jobs on a Forge queue (`ai-triage`, worker timeout 180 s). The panel shows a spinner and refreshes until the result arrives.
- **Anthropic:** one structured-output call (`client.beta.messages.parse` with a JSON schema) at low effort. The default model is Claude Opus 5.5; admins can choose Sonnet 5.5 or Haiku 5.5 instead. On Opus and Sonnet, server-side refusal fallback (`fallbacks: "default"`) is on.
- **OpenAI:** Chat Completions with a strict `json_schema` response format and `reasoning_effort: "low"`. If the model rejects `reasoning_effort`, the call is retried once without it. There is no hard-coded model list: saving the key fetches the account's own models, keeps the chat models, and the admin picks one (the default prefers gpt-5.1, gpt-5, gpt-4.1, gpt-4o, in that order).
- **Both providers** use the same prompt, schema and validation, so results look the same in the panel. One key is stored per provider, so admins can switch providers without re-entering keys.
- **Not supported yet:** Azure OpenAI and other custom endpoints. Forge requires every outside address to be declared in the manifest in advance, so customer-specific endpoints need a different design.
- **What is sent:** the request summary, description (cut at 6,000 characters) and request type, plus up to 10 earlier requests (summary and 600 characters each) that a loose keyword pass picked out. Reporter names are not sent.
- **Validation:** the output is checked against what was sent. Invented issue keys, unknown rule ids and unknown priorities are dropped. Customer text is escaped and marked as data, to resist instructions hidden in it.
- **The key:** stored with Forge `kvs.setSecret`, checked against Anthropic before saving, and shown only as its last 4 characters. Only Jira admins can set or remove it.
- **Manual runs:** "Run AI" from the panel runs as the app, not as the agent who clicked, because queue workers have no user context.

It covers these Atlassian feature requests: JSDCLOUD-4685 (merge requests, 1,235 votes), JSDCLOUD-12765 (canned responses, 1,177 votes) and JSDCLOUD-106 (routing to a group, 550 votes).

## Layout

| Path | What |
|---|---|
| `manifest.yml` | Modules: the Rovo agent with its 7 actions, the request-view panel, the admin page and the request-created trigger |
| `src/lib/text.js`, `src/lib/rules.js` | Pure logic: text extraction, keywords, similarity scoring, rule matching, templates (unit-tested) |
| `src/lib/jira.js` | Jira and JSM REST calls: search, edit, assign, comment, participants, link, close |
| `src/lib/ai-core.js`, `src/lib/ai.js` | AI triage: providers, prompt, output schema and validation (unit-tested), and the Anthropic and OpenAI calls plus key storage |
| `src/worker.js` | Queue worker that runs AI jobs |
| `src/lib/config.js` | Settings, rules and templates stored in Forge storage |
| `src/triage.js` | Analyses a request and runs the trigger for newly created requests |
| `src/resolver.js`, `src/actions.js` | Back ends for the panel and admin page, and the Rovo actions |
| `src/frontend/*.jsx` | Screens built with UI Kit, Atlassian's native UI library |
| `src/prompts/agent.md` | Instructions for the Rovo agent |

## Run it

You need a Node version the Forge CLI supports: 22.23.4 or later in 22.x, 24.22.1 or later in 24.x, or 26.12.1+. Node 25 is refused. If your default Node is 25, use `./forge.sh <command>`, which runs the project's Forge CLI on Node 24.

```bash
npm install
npm test                       # unit tests for the pure logic
npx forge login                # API token from id.atlassian.com
npx forge register             # creates the app and writes the real app ID into manifest.yml
npx forge deploy
npx forge install --demo-site  # or: npx forge install, then pick your JSM site
```

Then:
1. In Jira go to **Settings → Apps → Triage Agent settings**. Add a few routing rules and decide whether routing applies automatically.
2. Create a request in a service project, then create a second one with similar wording. The second gets an internal note pointing to the first.
3. Open the second request. The **Triage** panel on the right shows the routing, the duplicate with a **Merge** button, and the reply templates.
4. Open Rovo chat on the request, choose **Triage Agent**, and ask "Triage this request".

`npx forge tunnel` reloads your code changes live while you develop.

## Known limits and next steps

- **Similarity is word overlap.** It catches reworded duplicates that share words, not paraphrases with no words in common. The Rovo agent covers those cases, and the Forge LLM API or embeddings could be added later as a paid "Advanced" edition.
- **Assignee is an account ID** in the admin rule form. Replace it with a user picker.
- **"Assign to a group"** works through labels and components today. Next step: write to the Atlassian Teams field.
- **Ask on transition.** Not built yet: offering templates automatically when an agent resolves a request (the full ask in JSDCLOUD-12765).
- **Tested live (2026-12-05) on the demo site one-atlas-bxea.atlassian.net:** a new request in ITS got an internal note listing 3 earlier VPN requests (70%, 50% and 44% similar) within about 1.5 seconds. Not yet clicked through in a browser: the Triage panel, the admin page, merging, and the Rovo agent.
- **Duplicate search** runs one `text ~` clause per keyword, joined with OR. A single `text ~ "a b c"` requires every word, which missed reworded duplicates; that was found in the live test and fixed.

## Before listing on the Marketplace

See `launch/README.md`: the launch plan, listing copy, policies site, Privacy & Security answers, reviewer notes and demo video. The first release is free; paid licensing can follow once there is a company email domain (Atlassian rejects Gmail for paid-via-Atlassian apps).
