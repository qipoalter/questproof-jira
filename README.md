# TrueMark for Jira — opportunity trap checker with evidence

**Paste a quest page. Get proof of what's clean, what's a trap — inside the Jira issue.**

Built for **Codegeist 2026** (Atlassian's Forge hackathon), category **Apps for
Business Teams**, plus the **Best Agents - Rovo/Assignable agents** bonus
(the app ships a `rovo:agent` with a reusable `check-quest` action).

## The problem

Teams that track airdrop, bounty and quest opportunities in Jira (growth, community,
Web3 ops) open every quest page by hand and guess: is this actually free, or is it a
deposit / paid-pass / identity-KYC trap dressed up as a quest? One wrong wallet
signature or "small deposit to unlock" costs real money. The check is repetitive,
easy to skip under time pressure, and the reasoning never lands in the issue.

## Who it's for

The person triaging quest/bounty links in Jira who must answer, in the issue, with
evidence: *do this, skip that, and here's the line from the page that proves it.*

## How it works

1. Open the **TrueMark** panel on a Jira issue (or the TrueMark global page).
   Quest links already in the issue description are detected and offered as
   one-click checks.
2. Paste a quest page URL, or paste the quest list text (for login-walled pages).
   Two one-click demos (clean page / trap page) are built in for judges.
3. The Forge resolver fetches the page server-side (https only, 512 KB cap,
   private/local addresses blocked), strips it to text, and runs a deterministic
   rules engine:
   - structured quest extraction (task, platform, estimated minutes, reward only
     when the page actually states one — otherwise "not stated", never invented);
   - trap flags per quest and per page — deposit, payment, identity KYC, risky
     wallet action, share/spam, referral-gated — **every flag carries the quoted
     line from the page as evidence**;
   - a GO / CAUTION / SKIP verdict with its thresholds printed in the panel;
   - a clean checklist (fastest first), a skip/caution list with evidence, and a
     markdown report you can copy — or post straight as a comment on the issue
     with one click, so the decision and its evidence stay in the issue.
4. Honesty rules are part of the product: unknown risk is labelled
   **"not detected"** — never "safe" — and negations like "no purchase needed"
   are not flagged as traps.

No data leaves Atlassian Cloud except the fetch of the URL the user pasted.
No secrets, no API keys, no paid services.

## Architecture

- `manifest.yml` — `jira:issuePanel` + `jira:globalPage`, UI Kit frontend
  (`render: native`), one resolver function, external fetch permission for the
  user-supplied quest URL (domain unknown in advance; see manifest comment).
- `src/frontend/index.jsx` — UI Kit panel (search-first, empty state, demos,
  verdict, trap scan, checklist, markdown export).
- `src/index.js` — resolver: input validation, server-side fetch, honest errors
  with paste-text fallback.
- `src/lib/jira.js` — ADF text/link extraction and report-to-comment conversion.
- `src/lib/rovo.js` — pure Rovo action logic (same engine, agent-shaped output).
- `src/lib/analyze.js` — deterministic TrueMark engine (extraction, flags,
  scoring, markdown). `src/lib/html.js` — dependency-free HTML-to-text + URL guard.
- `test/` + `fixtures/` — node:test suite over clean/trap fixtures.

## Rovo agent

Ask **TrueMark** in Rovo: *"Check this quest page for traps"* and give it a
URL or paste the quest list. The agent calls the `check-quest` action and
answers with the verdict first, the clean checklist, and every flagged quest
with its quoted evidence — never the word "safe" for undetected risk, and
never an invented reward. Other agents can invoke `check-quest` as a tool.

## Run the tests

```bash
npm test
```

## Deploy (needs your Atlassian account)

```bash
npm install -g @forge/cli   # or use the devDependency: npx forge --version
forge login                 # Atlassian account + API token
forge register              # creates the app id and writes it into manifest.yml
                            # (or: forge create, then copy this code in)
npm install
forge lint
forge deploy
forge install-app               # pick your Jira Cloud site (free developer site works)
```

Then open any Jira issue → Apps → **TrueMark — quest trap check**, and try the
two demo buttons first. A free Atlassian Cloud developer license/site is enough;
no payment method is required for Forge development.

## Prior work & AI assistance disclosure

- The TrueMark analysis engine (`src/lib/analyze.js`) was first built on
  **15 December 2026** as a standalone web prototype, during the Codegeist 2026
  submission period (27 Oct – 22 Dec 2026). This Forge app — manifest, Jira
  issue panel + global page, UI Kit frontend, resolver, server-side fetch with
  URL guards, demo fixtures in-panel, and this packaging — was built for
  Codegeist by adapting that engine to Forge. No third-party code is reused;
  the only dependencies are Atlassian's Forge packages and React.
- AI assistance: an AI coding assistant (Muse) helped write and test this code.
  The concept, honesty rules and product decisions are the author's; all code
  was reviewed and is covered by the test suite in `test/`.

## Limitations

- Pages that need JavaScript rendering or login return little text; the panel
  says so honestly and offers paste-text instead.
- The engine reads page text only. "Not detected" is not a guarantee — always
  re-check before connecting a wallet or signing anything.
