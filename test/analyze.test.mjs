import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeText, extractQuests, toMarkdown } from "../src/lib/analyze.js";
import { htmlToText, htmlTitle, validateQuestUrl } from "../src/lib/html.js";
import { checkQuestText } from "../src/lib/rovo.js";

const safe = readFileSync(new URL("../fixtures/safe.txt", import.meta.url), "utf8");
const trap = readFileSync(new URL("../fixtures/trap.txt", import.meta.url), "utf8");

test("safe fixture: quests extracted, verdict GO, no high flags", () => {
  const r = analyzeText(safe);
  assert.ok(r.quests.length >= 5, `expected >=5 quests, got ${r.quests.length}`);
  assert.equal(r.score.verdict, "GO");
  assert.equal(r.score.result, "CLEAN");
  assert.equal(r.pageFlags.filter((f) => f.status === "detected" && f.severity === "high").length, 0);
  assert.ok(r.checklist.length >= 5);
});

test("trap fixture: deposit/KYC/paid detected with evidence, verdict SKIP", () => {
  const r = analyzeText(trap);
  assert.equal(r.score.verdict, "SKIP");
  assert.equal(r.score.result, "AVOID");
  for (const id of ["deposit", "kyc", "paid"]) {
    const f = r.pageFlags.find((x) => x.id === id);
    assert.equal(f.status, "detected", id);
    assert.ok(f.evidence && f.evidence.length > 5, `${id} needs quoted evidence`);
  }
  assert.ok(r.skipped.length >= 4);
});

test("honesty: unknown risk is 'not detected', never 'safe'; unstated reward stays null", () => {
  const r = analyzeText("Follow us on X.\nJoin our Discord server.");
  for (const f of r.pageFlags) assert.ok(["detected", "not detected"].includes(f.status));
  assert.ok(r.quests.every((q) => q.reward === null));
  assert.ok(!JSON.stringify(r.pageFlags).includes('"safe"'));
});

test("negation: 'no purchase needed' is not a trap", () => {
  const r = analyzeText("Complete quests to earn points. No purchase needed to participate.\nFollow us on X to earn 50 points.");
  assert.equal(r.pageFlags.find((f) => f.id === "paid").status, "not detected");
});

test("extraction: reward and platform parsed when stated", () => {
  const qs = extractQuests("Complete the quiz on Galxe to earn 100 points.");
  assert.equal(qs.length, 1);
  assert.match(qs[0].reward, /100/);
  assert.equal(qs[0].platform, "Galxe");
});

test("empty/garbage text: CAUTION with honest reason, no crash", () => {
  const r = analyzeText("hello world this is not a quest page at all");
  assert.equal(r.score.verdict, "CAUTION");
  assert.equal(r.quests.length, 0);
});

test("markdown export contains plain result, clean list and exact words", () => {
  const md = toMarkdown({ ...analyzeText(trap), title: "Trap demo", engine: "test" });
  assert.match(md, /Result: AVOID/);
  assert.match(md, /exact words:/);
  assert.match(md, /not detected|detected/);
});

test("html: strips scripts/styles/tags, keeps quest lines, reads title", () => {
  const html = `<html><head><title>Quest &amp; Earn</title><style>.x{}</style></head>
    <body><script>alert(1)</script><h1>Quests</h1><ul>
    <li>Follow us on X to earn 50 points.</li>
    <li>Deposit 100 USDT to unlock rewards.</li></ul></body></html>`;
  assert.equal(htmlTitle(html), "Quest & Earn");
  const text = htmlToText(html);
  assert.ok(!text.includes("alert"));
  const r = analyzeText(text);
  assert.equal(r.pageFlags.find((f) => f.id === "deposit").status, "detected");
});

test("url validation: https only, private hosts blocked", () => {
  assert.equal(validateQuestUrl("https://galxe.com/quest/123").ok, true);
  assert.equal(validateQuestUrl("http://galxe.com/quest/123").ok, false);
  assert.equal(validateQuestUrl("https://localhost:3000/admin").ok, false);
  assert.equal(validateQuestUrl("https://192.168.1.1/").ok, false);
  assert.equal(validateQuestUrl("not a url").ok, false);
});


test("rovo action: trap text returns AVOID with exact words", () => {
  const trap = readFileSync(new URL("../fixtures/trap.txt", import.meta.url), "utf8");
  const r = checkQuestText({ questText: trap });
  assert.equal(r.ok, true);
  assert.equal(r.result, "AVOID");
  assert.ok(r.avoidOrBeCareful.length > 0);
  assert.ok(r.avoidOrBeCareful.every((q) => q.exactWords && q.problems.length));
  assert.match(r.honestyNote, /never a promise that a page is safe/);
});

test("rovo action: empty input is an honest error, not a verdict", () => {
  const r = checkQuestText({ questText: "hi" });
  assert.equal(r.ok, false);
  assert.equal(r.verdict, undefined);
});

import { adfToText, extractUrls, markdownToAdf } from "../src/lib/jira.js";

test("jira: issue description ADF yields quest links", () => {
  const adf = { type: "doc", version: 1, content: [
    { type: "paragraph", content: [
      { type: "text", text: "Evaluate https://quests.example.com/season2, and https://galxe.com/x." },
    ]},
  ]};
  assert.deepEqual(extractUrls(adfToText(adf)),
    ["https://quests.example.com/season2", "https://galxe.com/x"]);
});

test("jira: markdown report becomes ADF comment with headings", () => {
  const adf = markdownToAdf("# QuestProof report\n\n**Verdict: SKIP**\n\n## Checklist\n- [ ] Follow on X");
  assert.equal(adf.type, "doc");
  assert.equal(adf.content[0].type, "heading");
  assert.match(JSON.stringify(adf), /Verdict: SKIP/);
  assert.doesNotMatch(JSON.stringify(adf), /\*\*/);
});

test("modern traps: upfront fee, documents, off-platform, guaranteed returns", async () => {
  const { analyzeText } = await import("../src/lib/analyze.js");
  const r = analyzeText([
    "Pay the $499 activation fee to unlock partner pricing.",
    "Upload your company registration documents and bank statement.",
    "Contact us on WhatsApp to continue onboarding.",
    "Guaranteed returns, double your investment in 90 days.",
    "Register your company profile to join the program.",
  ].join("\n"));
  const detected = r.pageFlags.filter((f) => f.status === "detected").map((f) => f.id);
  assert.ok(detected.includes("upfront-fee"));
  assert.ok(detected.includes("document-request"));
  assert.ok(detected.includes("off-platform"));
  assert.ok(detected.includes("guaranteed-return"));
  assert.ok(r.moneyAtRisk.some((m) => m.includes("499")));
});

test("team policies change verdict deterministically", async () => {
  const { analyzeText } = await import("../src/lib/analyze.js");
  const text = "Follow Aurora on X to earn 50 points.\nShare on X and retweet the announcement.";
  assert.equal(analyzeText(text, { policy: "strict" }).score.verdict, "SKIP");
  assert.equal(analyzeText(text, { policy: "balanced" }).score.verdict, "CAUTION");
});

test("connection profile detects login methods and credential traps", async () => {
  const { analyzeText } = await import("../src/lib/analyze.js");
  const r = analyzeText("Continue with Google to join.\nConnect your wallet to claim.\nEnter your password and share your OTP code with support.\nApprove unlimited spending to activate.");
  const labels = r.connection.methods.map((m) => m.label);
  assert.ok(labels.includes("Google sign-in"));
  assert.ok(labels.includes("Wallet connect"));
  const detected = r.pageFlags.filter((f) => f.status === "detected").map((f) => f.id);
  assert.ok(detected.includes("credential-request"));
  assert.ok(detected.includes("wallet-permission"));
});

test("wallet safety flags drain patterns as high risk", async () => {
  const { analyzeText } = await import("../src/lib/analyze.js");
  const r = analyzeText("Validate your wallet to claim your airdrop.\nImport your seed phrase to sync your wallet.\nApprove unlimited spending to activate rewards.");
  assert.ok(r.wallet.level.startsWith("HIGH RISK"));
  assert.ok(r.wallet.dangers.length >= 2);
});

test("trust signals separate new from scam", async () => {
  const { analyzeText } = await import("../src/lib/analyze.js");
  const r = analyzeText("Our team built this new quest platform.\nRead the documentation and roadmap.\nTerms of service and privacy policy apply.\nFollow us on X to earn 10 points.");
  assert.ok(r.trust.stated >= 3);
  assert.ok(r.trust.note.includes("not proof of a scam"));
});

test("clone domain, origin socials, trust strength", async () => {
  const { analyzeText } = await import("../src/lib/analyze.js");
  const r = analyzeText("Claim your Binance rewards now.\nFollow us https://x.com/binance and join https://discord.gg/binance\nDeposit 100 USDT to unlock.", { source: "https://binance-claim-rewards.xyz/claim" });
  assert.ok(r.domain.warnings.some((w) => w.includes("clone")));
  assert.ok(r.origin.socials.length >= 2);
  assert.ok(r.strength.score < 55);
});
