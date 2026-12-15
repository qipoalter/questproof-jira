// Rovo agent action logic — pure, no Forge imports, unit-tested.
// The action returns the same plain-words report as the Jira panel,
// so a Rovo agent can answer "is this clean or a trap?" and show the
// exact words from the page, not a guess.
import { analyzeText, toMarkdown } from "./analyze.js";

export function checkQuestText({ questText, source } = {}) {
  const text = String(questText || "").trim();
  if (text.length < 20) {
    return {
      ok: false,
      error: "Paste the task list text (at least a few lines) so TrueMark can check it and show the exact words.",
    };
  }
  const result = analyzeText(text.slice(0, 200_000), {
    title: "Quest checked via Rovo",
    source: source || "Rovo agent",
    engine: "deterministic rules (TrueMark engine)",
  });
  return {
    ok: true,
    result: result.score.result,
    reason: result.score.reason,
    counts: result.score.counts,
    cleanChecklist: result.checklist.map((q) => ({
      quest: q.name, platform: q.platform, estMinutes: q.estMinutes,
      reward: q.reward || "not stated",
    })),
    avoidOrBeCareful: result.skipped.map((q) => ({
      quest: q.name,
      problems: q.flags.map((f) => f.label),
      exactWords: q.evidence,
    })),
    whatWeChecked: result.pageFlags.map((f) => ({
      check: f.label, status: f.status, exactWords: f.evidence,
    })),
    markdownReport: toMarkdown(result),
    honestyNote: "\"Not detected\" means we found no sign of it in the text. It is never a promise that a page is safe. Check again before connecting a wallet or signing anything.",
  };
}
