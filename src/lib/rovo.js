// Rovo agent action logic — pure, no Forge imports, unit-tested.
// The action returns the same evidence-quoted report as the Jira panel,
// so a Rovo agent (or any agent invoking this action as a tool) can answer
// "is this quest clean or a trap?" with proof, not a guess.
import { analyzeText, toMarkdown } from "./analyze.js";

export function checkQuestText({ questText, source } = {}) {
  const text = String(questText || "").trim();
  if (text.length < 20) {
    return {
      ok: false,
      error: "Paste the quest list text (at least a few lines) so QuestProof can check it with evidence.",
    };
  }
  const result = analyzeText(text.slice(0, 200_000), {
    title: "Quest checked via Rovo",
    source: source || "Rovo agent",
    engine: "deterministic rules (QuestProof engine)",
  });
  return {
    ok: true,
    verdict: result.score.verdict,
    reason: result.score.reason,
    counts: result.score.counts,
    cleanChecklist: result.checklist.map((q) => ({
      quest: q.name, platform: q.platform, estMinutes: q.estMinutes,
      reward: q.reward || "not stated",
    })),
    skipOrCaution: result.skipped.map((q) => ({
      quest: q.name,
      flags: q.flags.map((f) => f.label),
      evidence: q.evidence,
    })),
    trapScan: result.pageFlags.map((f) => ({
      check: f.label, status: f.status, evidence: f.evidence,
    })),
    markdownReport: toMarkdown(result),
    honestyNote: "\"Not detected\" means no evidence in the page text, not a safety guarantee. Re-check before connecting a wallet or signing anything.",
  };
}
