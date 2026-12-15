import ResolverModule from "@forge/resolver";
import apiModule, { fetch, route } from "@forge/api";

// Forge bundler CJS interop: default export may arrive wrapped.
const Resolver = ResolverModule.default ?? ResolverModule;
const api = apiModule.default ?? apiModule;
import { analyzeText, toMarkdown } from "./lib/analyze.js";
import { htmlToText, htmlTitle, validateQuestUrl } from "./lib/html.js";
import { checkQuestText } from "./lib/rovo.js";
import { adfToText, extractUrls, markdownToAdf } from "./lib/jira.js";

const MAX_BYTES = 512 * 1024;
const MAX_TEXT_CHARS = 200_000;

const resolver = new Resolver();

// Demo fixtures so judges can see both outcomes in one click, no URL needed.
const EXAMPLES = {
  safe: [
    "Aurora Testnet Quest Season 2",
    "Complete quests to earn points. No purchase needed to participate.",
    "Follow Aurora on X to earn 50 points.",
    "Join the Aurora Discord server and say hello in introductions for 50 points.",
    "Visit the Aurora website and read the testnet guide for 20 points.",
    "Complete the quiz about Aurora rollups to earn 100 points.",
    "Daily check-in on the dashboard earns 10 points every day.",
    "Watch the launch video on YouTube for 30 points.",
    "Rewards are points only. Points do not guarantee any token allocation.",
  ].join("\n"),
  trap: [
    "MegaYield Airdrop — Guaranteed Rewards!",
    "Follow MegaYield on X to earn 50 points.",
    "Deposit at least 100 USDT to unlock your airdrop allocation.",
    "Complete identity verification with your passport and selfie verification to claim.",
    "Buy the premium pass for a $25 entry fee to double your points.",
    "Connect your wallet and sign the transaction to activate rewards.",
    "Invite 10 friends, referral required before any payout.",
    "Share on X every day and retweet our posts to stay eligible.",
    "Stake your tokens for 90 days to qualify for the final snapshot.",
  ].join("\n"),
  vendor: [
    "Partner Program — Earn with CloudScale",
    "Register your company profile to join the partner program.",
    "Pay the $499 activation fee to unlock partner pricing.",
    "Upload your company registration documents and bank statement for verification.",
    "Contact us on WhatsApp to continue onboarding faster.",
    "Limited spots: only 5 partner slots left this quarter, act now.",
    "Download our partner app APK to track commissions.",
    "Guaranteed returns for early partners, double your investment in 90 days.",
  ].join("\n"),
  caution: [
    "Aurora Community Grants — Round 3",
    "Submit your project proposal in the form to apply for a grant.",
    "Join the Discord and introduce your team.",
    "Share on X and retweet the announcement to boost your application.",
    "Invite 3 friends from your community to support your proposal.",
    "Read the grant guidelines and answer the quiz.",
    "Complete identity verification with your passport if your grant is approved.",
  ].join("\n"),
};

function report(text, meta) {
  const result = analyzeText(text, { ...meta, engine: "deterministic rules (QuestProof engine)" });
  return { ok: true, result, markdown: toMarkdown(result) };
}

resolver.define("analyze", async ({ payload }) => {
  const { url, text, example, policy } = payload || {};

  if (example && EXAMPLES[example]) {
    return report(EXAMPLES[example], {
      title: example === "safe" ? "Demo: clean quest page" : "Demo: trap quest page",
      source: "built-in demo", policy,
    });
  }

  if (text && String(text).trim().length >= 20) {
    return report(String(text).slice(0, MAX_TEXT_CHARS), { title: "Pasted quest text", source: "pasted text", policy });
  }

  if (url && String(url).trim()) {
    const check = validateQuestUrl(url);
    if (!check.ok) return { ok: false, error: check.error };
    let res;
    try {
      res = await fetch(check.url, {
        headers: { "user-agent": "QuestProof-for-Jira/1.0 (+https://developer.atlassian.com/platform/forge/)" },
      });
    } catch (e) {
      return {
        ok: false,
        error: `Could not fetch that page (${e.message}). Some quest pages block bots or need login — paste the quest list text instead.`,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        error: `The page answered HTTP ${res.status}. Paste the quest list text instead and QuestProof will check that.`,
      };
    }
    const html = (await res.text()).slice(0, MAX_BYTES);
    const pageText = htmlToText(html).slice(0, MAX_TEXT_CHARS);
    if (pageText.length < 20) {
      return {
        ok: false,
        error: "That page returned almost no readable text (it may need JavaScript or login). Paste the quest list text instead.",
      };
    }
    return report(pageText, { title: htmlTitle(html) || check.url, source: check.url, policy });
  }

  return { ok: false, error: "Paste a quest page URL or the quest list text first." };
});


// Jira context: quest links already sitting in this issue, one click to check.
resolver.define("issueContext", async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) return { ok: true, issueKey: null, links: [] };
  try {
    const res = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,description`
    );
    if (!res.ok) return { ok: true, issueKey, links: [] };
    const issue = await res.json();
    const text = `${issue.fields?.summary || ""}\n${adfToText(issue.fields?.description)}`;
    return { ok: true, issueKey, links: extractUrls(text) };
  } catch {
    return { ok: true, issueKey, links: [] };
  }
});

// Post the report as an issue comment, as the user, so the decision and its
// evidence stay in the issue instead of a chat thread.
resolver.define("postReport", async ({ payload, context }) => {
  const issueKey = context?.extension?.issue?.key;
  const markdown = String(payload?.markdown || "").trim();
  if (!issueKey) return { ok: false, error: "Open QuestProof from a Jira issue to post the report there." };
  if (!markdown) return { ok: false, error: "Run a check first, then post its report." };
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: markdownToAdf(markdown.slice(0, 30_000)) }),
    });
    if (!res.ok) return { ok: false, error: `Jira answered HTTP ${res.status} when posting the comment.` };
    return { ok: true, issueKey };
  } catch (e) {
    return { ok: false, error: `Could not post the comment (${e.message}). Copy the markdown report instead.` };
  }
});

// Turn the clean checklist into real Jira subtasks under this issue.
resolver.define("createSubtasks", async ({ payload, context }) => {
  const issueKey = context?.extension?.issue?.key;
  const items = Array.isArray(payload?.items) ? payload.items.slice(0, 20) : [];
  if (!issueKey) return { ok: false, error: "Open QuestProof from a Jira issue to create subtasks there." };
  if (!items.length) return { ok: false, error: "No clean checklist items to create." };
  const projectKey = issueKey.split("-")[0];
  let subtaskTypeId = null;
  try {
    const meta = await api.asUser().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
    if (meta.ok) {
      const types = (await meta.json()).issueTypes || [];
      const sub = types.find((t) => t.subtask) || types.find((t) => /sub/i.test(t.name));
      if (sub) subtaskTypeId = sub.id;
    }
  } catch {}
  const created = [];
  for (const item of items) {
    const summary = String(item.name || "QuestProof task").slice(0, 240);
    const fields = { project: { key: projectKey }, parent: { key: issueKey }, summary,
      issuetype: subtaskTypeId ? { id: subtaskTypeId } : { name: "Subtask" } };
    const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields }),
    });
    if (!res.ok) return { ok: false, error: `Jira answered HTTP ${res.status} creating subtasks after ${created.length} created.`, created };
    created.push((await res.json()).key);
  }
  return { ok: true, issueKey, created };
});

export const handler = resolver.getDefinitions();

// Rovo agent action (bonus: Best Agents - Rovo/Assignable agents).
// Accepts pasted quest text, or a quest URL fetched server-side like the panel.
export async function checkQuest(payload) {
  const { questUrl, questText } = payload || {};
  if (questText && String(questText).trim().length >= 20) {
    return checkQuestText({ questText, source: "Rovo agent (pasted text)" });
  }
  if (questUrl && String(questUrl).trim()) {
    const check = validateQuestUrl(questUrl);
    if (!check.ok) return { ok: false, error: check.error };
    try {
      const res = await fetch(check.url, {
        headers: { "user-agent": "QuestProof-for-Jira/1.0 (+https://developer.atlassian.com/platform/forge/)" },
      });
      if (!res.ok) return { ok: false, error: `The page answered HTTP ${res.status}. Paste the quest list text instead.` };
      const html = (await res.text()).slice(0, MAX_BYTES);
      const pageText = htmlToText(html).slice(0, MAX_TEXT_CHARS);
      if (pageText.length < 20) return { ok: false, error: "That page returned almost no readable text (JavaScript/login wall). Paste the quest list text instead." };
      return checkQuestText({ questText: pageText, source: check.url });
    } catch (e) {
      return { ok: false, error: `Could not fetch that page (${e.message}). Paste the quest list text instead.` };
    }
  }
  return { ok: false, error: "Give QuestProof a quest page URL or the quest list text to check." };
}
