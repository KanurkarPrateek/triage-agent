# Launch plan: Triage Agent on the Atlassian Marketplace

Everything needed to list Triage Agent for Jira Service Management, by katyarailabs. Steps marked **You** need your accounts, your signature or your identity. The rest is done or scripted here.

Sources: Atlassian's developer docs, read on 2026-12-05. They are linked inline below. Where Atlassian's own pages disagree, this plan takes the stricter reading.

## Decision: launch as a free app

- **Paid-via-Atlassian rules out a Gmail account.** Atlassian rejects Gmail and other personal domains for paid apps, and paid apps need more security and legal work.
- **Free gets approved fastest, and nothing is lost.** The app is useful without an AI key, which a free listing requires. Customers pay their own AI provider, so you carry no AI cost.
- **Paid can come later.** Once you have a company domain, add `app.licensing.enabled: true` and a price (suggested: free up to 10 users, then about $1 per user per month). Switching to paid needs Atlassian's re-approval.

## Status

| # | Step | Who | Status |
|---|---|---|---|
| 1 | Code ready: tests pass, no high or critical vulnerabilities, Rovo security requirements 13 and 14 met | Done | ✅ v4.1.0 on development |
| 2 | Listing copy within the character limits (`listing.md`, `node check-listing.mjs`) | Done | ✅ |
| 3 | Logo 144 px and banner 1120×548 (`../assets/`) | Done | ✅ |
| 4 | Docs, privacy policy, DPA, security, terms and support site (`site/`) | Done, needs your details | ⏳ fill `site/config.json` |
| 5 | Privacy & Security tab answers (`privacy-security-tab.md`) | Done | ✅ paste in |
| 6 | Reviewer notes: scopes, remote hosts, Rovo checks (`reviewer-notes.md`) | Done | ✅ paste in |
| 7 | Demo video (`video/triage-agent-demo.mp4`, 69 s, VoiceStudio voiceover "The Teacher") | Done without AI | ⏳ AI/BYOK scenes need an API key |
| 8 | Screenshots 1840×900 and 580×330 (`screenshots/`) | Highlights 1 and 2 done | ⏳ highlight 3 (AI) needs an API key |
| 9 | Deploy to production | **You** | ✅ v2.0.0, 2026-12-05. Redeploy for the demo fixes (below) |
| 10 | Turn on sharing | **You** | ⏳ |
| 11 | Publish the Developer Space and accept the Partner Agreement | **You** | ⏳ |
| 12 | Put the site online | Me, after step 4 | ⏳ |
| 13 | Create the listing, P&S tab, submit | **You** (copy-paste) | ⏳ |
| 14 | Partner verification (ID check) within 14 days | **You** | ⏳ after submitting |

## Bugs found while recording the demo (fixed on development, not yet on production)
- Merge failed with "Unexpected end of JSON input": Jira's link endpoint returns an empty body. Fixed in `src/lib/jira.js`.
- The merge confirm stayed open after merging. It now closes.
- Closed requests were offered as merge targets. They are now listed for reference only.
- The key-status badge was clipped to "n..". Fixed.
- Reply and template boxes showed 2 lines. Now 7 and 5.

Run `! ./forge.sh deploy -e production` again before submitting.

## Your steps, in order

### A. Fill in your details (5 minutes)
Edit `site/config.json`:
- `LEGAL_NAME`: your full legal name, or your company's if you have one. The policies name this person or company as responsible for the app.
- `POSTAL_ADDRESS`: required by privacy law for the contact section.
- `CONTACT_EMAIL` and `SECURITY_EMAIL`: they can be the same inbox. A Gmail address is allowed for a free app. An address on your own domain looks more trustworthy.
- `EFFECTIVE_DATE`: the day the policies go live.
- `SITE_URL`: where the site will live. If you agree, I'll set up GitHub Pages at `https://kanurkarprateek.github.io/triage-agent/`.

Then tell me, and I'll build the site, check the links and publish it.

> The privacy policy, DPA and terms are careful drafts that match what the code does. They are not legal advice. If you can, have a lawyer read them, especially the DPA.

### B. Deploy to production
From `triage-agent/`, in this session:
```
! ./forge.sh deploy -e production
```
The production environment has the same code as development (v4.1.0). The Forge CLI may ask you to approve the major-version rule; answer yes.

### C. Turn on sharing
[developer.console.atlassian.com](https://developer.atlassian.com/console/myapps/) → **Triage Agent for JSM** → **Distribution** → **Edit** → choose **Sharing** (not "Sharing within organization") → select Jira Service Management → **Save changes**.
Once the app is listed you can no longer share an install link from here. Test new versions on development.

### D. Publish your Developer Space: this is where you sign
Developer console → your Developer Space → **Settings** → **Make public on Marketplace** → **Review & publish** → accept → **Accept & publish**.
- **Before you start:** the space needs a billing account and your billing consent, and its name becomes your public vendor name. Set it to `katyarailabs` first.
- **What you accept here:**
  - The [Atlassian Marketplace Partner Agreement](https://www.atlassian.com/licensing/marketplace/publisheragreement). It covers listing rules, revenue share if you ever charge, Atlassian's right to remove apps, and your security duties under the [Security Bug Fix Policy](https://developer.atlassian.com/platform/marketplace/security-bugfix-policy/): critical fixes within 10 days, high within 4 weeks.
  - The [Atlassian Developer Terms](https://developer.atlassian.com/platform/marketplace/atlassian-developer-terms/), which already apply from when you registered the app.
- **This can't be undone.** A published space can't be unpublished.

### E. Two small accounts
- **Security contact:** sign up at [ecosystem.atlassian.net](https://ecosystem.atlassian.net) with your `SECURITY_EMAIL`. Atlassian sends vulnerability tickets there, and the review checks that it exists.
- **Developer Community:** make sure one partner contact has an account at [community.developer.atlassian.com](https://community.developer.atlassian.com). The approval guidelines require it.

### F. Create the listing
[marketplace.atlassian.com/manage/apps/create](https://marketplace.atlassian.com/manage/apps/create):
1. Choose **Forge**, your Developer Space as vendor, and the app.
2. Copy each field from `listing.md`.
3. Upload `../assets/logo-144.png`, `../assets/banner-1120x548.png` and the screenshots in `screenshots/`.
4. Add the video link: upload `video/triage-agent-demo.mp4` to YouTube first, unlisted or public.
5. End user agreement: choose Atlassian's standard **Marketplace End User Agreement**.
6. Paste `reviewer-notes.md` into the notes and scopes fields.
7. Fill in the **Privacy and Security** tab from `privacy-security-tab.md`, then **Submit and publish**.
8. Submit the app.

### G. Partner verification (after submitting)
Atlassian opens a Partner Verification ticket. Within **14 days** you need to:
- Complete the Identity Information Collection form: a Stripe Identity check with a government ID and a selfie, on a phone with a camera.
- Answer the Partner Security Questionnaire.

Business details are also asked for. As an individual, give your own name and address. If it asks for a tax ID, answer honestly about what you have. If the 14 days run out, the ticket is rejected and you have to resubmit.

**Review time:** Atlassian quotes 5 to 15 business days, depending on the page.

## Agreements at a glance

| Agreement | Who signs | Where |
|---|---|---|
| Atlassian Developer Terms | You (already, when registering the app) | Developer console |
| Marketplace Partner Agreement | You | Step D |
| Marketplace End User Agreement (between you and customers) | Choose Atlassian's standard one | Step F5 |
| Privacy policy | You publish it | `site/pages/privacy.html` |
| Data Processing Addendum | You publish it; customers accept it by using the app | `site/pages/dpa.html` |
| Extra AI terms (bring your own key, suggestions only) | You publish them | `site/pages/terms.html` |
| Security and vulnerability policy | You publish it | `site/pages/security.html` |
| Support policy | You publish it | `site/pages/support.html` |

## Risks and how this plan handles them

- **"Free app needs a third-party account" rejection:** the listing, docs and reviewer notes all say AI is optional and the core works with no account.
- **"Free listings are not supported" for apps with a required Atlassian app:** this applies to multi-product apps with `app.compatibility`. This app has none (single-product JSM), so it shouldn't apply. If a reviewer raises it, point to the app-compatibility page.
- **No "Runs on Atlassian" badge,** because the AI providers are declared. The listing is honest about this. A no-AI edition could get the badge later.
- **Data residency:** stored data stays in the customer's region, but AI processing does not. This is disclosed in the privacy policy and the P&S tab.
- **Rovo requirements 13 and 14:** inputs are validated and capped, actions run as the user, and actionVerbs are accurate.
- **Moderate npm advisories** (glob, minimatch) come from Atlassian's own build tooling, are not high or critical, and don't block review.

## After launch

- Keep `privacy-security-tab.md` and the privacy policy in step with the code. Any new outside host or new stored data means updating both before you deploy.
- Watch ecosystem.atlassian.net for security tickets. The fix clock starts when one is opened.
- Release notes for each version: a summary of up to 80 characters.
