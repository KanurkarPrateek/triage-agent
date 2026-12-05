# Privacy & Security tab: answers

Where: marketplace.atlassian.com → Manage partner account → the app → **Privacy and Security** → fill in → **Save and preview** → **Submit and publish**.
Treat this as required for a new cloud app; Atlassian's pages disagree on whether free apps must fill it in.
Atlassian says it is your legal responsibility that the answers are accurate. They match the code as of version 4.1.0. Re-check them whenever egress, storage or logging changes.

## Data storage and processing

| Question | Answer |
|---|---|
| Does the app store End-User Data outside Atlassian? | **No.** All storage is Forge hosted storage (KVS and Forge secret storage). |
| Does the app process End-User Data outside Atlassian or the user's browser? | **Yes, only when a customer admin turns on AI triage** (off by default). Data types: request summary, description (max 6,000 characters), request type, routing-rule names and keywords, and up to 10 related requests (key, summary, status, max 600 characters of description). No names, emails or account IDs. |
| Does the app log End-User Data? | **No.** Logs hold request keys, counts, model name, token counts and error messages, never request text, names or keys. |
| Does the app process or store logs outside Atlassian? | **No.** Logs stay in Forge. |
| Does the app expose remote REST APIs? | **No.** |

## Third parties

| Question | Answer |
|---|---|
| Does the app share End-User Data with third parties? | **Yes, at the customer's choice:** when AI triage is on, the data above goes to the AI provider the customer picks, under the customer's own API key and contract. |
| Third party 1 | Anthropic, PBC · `api.anthropic.com` · United States (and other regions under Anthropic's terms) · Purpose: AI triage (summary, priority, duplicate check, draft reply). |
| Third party 2 | OpenAI, L.L.C. · `api.openai.com` · United States (and other regions under OpenAI's terms) · Purpose: same as above. |
| Does the app share logs with third parties? | **No.** |

Note for the form: if it distinguishes the app's sub-processors from services the customer contracts directly, say that the AI providers are reached with the customer's own key under the customer's own agreement, and that Atlassian (Forge) is the only sub-processor of ours.

## Data residency

| Question | Answer |
|---|---|
| Supports data residency? | **Yes for stored data:** Forge hosted storage follows the host product's location. **Not for AI processing:** when AI triage is on, data is processed by the AI provider outside the pinned region. Say so in the free-text field. |
| Supports migrating in-scope data between locations? | Handled by Atlassian for Forge hosted storage. |

## Retention

| Question | Answer |
|---|---|
| Does the app keep End-User Data after uninstall? | **No app-side retention.** Atlassian soft-deletes Forge storage at uninstall and removes it on its own schedule. A reinstall within 21 days may relink the data. |
| Can customers request a custom retention period? | **No.** |

## Privacy and compliance

| Question | Answer |
|---|---|
| Privacy-enhancing technologies? | Data minimisation: no reporter identity is sent to AI, text is capped, and egress is off by default. |
| GDPR role | **Processor** for End-User Data handled inside Forge. **Controller** only for partner-account contact data, such as support emails. |
| CCPA role | Service provider. |
| DPA link | https://kanurkarprateek.github.io/triage-agent/dpa.html |
| EEA transfers / mechanism | SCCs (in the DPA). |
| Privacy policy link | https://kanurkarprateek.github.io/triage-agent/privacy.html |
| Security contact | prateek.kanurkar@katyar.com (must also have an account on ecosystem.atlassian.net) |
| Security policy link | https://kanurkarprateek.github.io/triage-agent/security.html |
| Bug bounty | No. |
| Encryption at rest | Yes, provided by Forge hosted storage. API keys are in Forge secret storage. |
| Uses shared secrets or personal access tokens for Atlassian APIs? | **No.** It uses Forge `asUser()` and `asApp()` only. It stores customer AI-provider keys, which the security requirements allow (requirement 15 covers only Atlassian credentials). |
| Certifications (SOC 2, ISO 27001, …) | None. |
| CAIQ Lite | Not completed yet. Optional. |
