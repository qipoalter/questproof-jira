import React, { useEffect, useState } from "react";
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Text,
  TextArea,
  Textfield,
} from "@forge/react";
import { invoke } from "@forge/bridge";

const VERDICT_APPEARANCE = { GO: "success", CAUTION: "moved", SKIP: "removed" };
const QUEST_APPEARANCE = { do: "success", caution: "moved", skip: "removed" };
const QUEST_LABEL = { do: "clean", caution: "caution", skip: "skip" };

function App() {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);
  const [showMarkdown, setShowMarkdown] = useState(false);
  const [issue, setIssue] = useState(null);
  const [posted, setPosted] = useState(null);
  const [policy, setPolicy] = useState("free-only");
  const [subtasks, setSubtasks] = useState(null);

  useEffect(() => {
    invoke("issueContext")
      .then((res) => setIssue(res))
      .catch(() => setIssue(null));
  }, []);

  async function run(payload) {
    setBusy(true);
    setError(null);
    setShowMarkdown(false);
    setPosted(null);
    try {
      const res = await invoke("analyze", { ...payload, policy });
      if (!res || res.ok === false) {
        setError((res && res.error) || "Analysis failed. Paste the quest list text and try again.");
        setData(null);
      } else {
        setData(res);
      }
    } catch (e) {
      setError(`Analysis failed (${e.message}). Paste the quest list text and try again.`);
      setData(null);
    } finally {
      setBusy(false);
    }
  }

  const r = data && data.result;

  return (
    <Stack space="space.200">
      <Heading as="h3">QuestProof — is this opportunity clean, or a trap?</Heading>
      <Text>
        Paste any opportunity page — quest, bounty, grant, hackathon, vendor or partner program —
        or paste its text. QuestProof flags deposit, payment and upfront fees, identity-KYC and
        document requests, risky wallet actions, guaranteed-return claims, urgency pressure,
        off-platform moves and referral gating. Every flag quotes the exact line from the page as
        evidence. "Not detected" means no evidence in the page text; it is never a safety guarantee.
      </Text>

      {issue && issue.links && issue.links.length > 0 && (
        <Stack space="space.100">
          <Text>Quest links found in this issue ({issue.issueKey}) — check one:</Text>
          {issue.links.map((link) => (
            <Button key={link} isDisabled={busy} onClick={() => { setUrl(link); run({ url: link }); }}>
              Check {link}
            </Button>
          ))}
        </Stack>
      )}

      <Textfield
        placeholder="Paste an opportunity page URL…"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      <TextArea
        placeholder="…or paste the page text here (works for login-walled pages too)"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Select
        label="Team policy"
        value={{ label: policy, value: policy }}
        onChange={(v) => setPolicy(v && v.value ? v.value : v)}
        options={[
          { label: "Free-only (default): no deposit, payment, or KYC", value: "free-only" },
          { label: "Strict: any trap flag fails the page", value: "strict" },
          { label: "Balanced: only high-severity traps block", value: "balanced" },
        ]}
      />
      <Inline space="space.100">
        <Button appearance="primary" isDisabled={busy} onClick={() => run({ url, text })}>
          {busy ? "Checking…" : "Check this page"}
        </Button>
        <Button isDisabled={busy} onClick={() => run({ example: "safe" })}>
          Demo: clean page
        </Button>
        <Button isDisabled={busy} onClick={() => run({ example: "trap" })}>
          Demo: trap page
        </Button>
        <Button isDisabled={busy} onClick={() => run({ example: "vendor" })}>
          Demo: vendor trap
        </Button>
        <Button isDisabled={busy} onClick={() => run({ example: "caution" })}>
          Demo: caution
        </Button>
      </Inline>

      {error && (
        <SectionMessage appearance="warning" title="Could not check that">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {r && (
        <Stack space="space.200">
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={VERDICT_APPEARANCE[r.score.verdict] || "default"}>
              {r.score.verdict}
            </Lozenge>
            <Text>
              {r.score.counts.total} quests · {r.score.counts.do} clean · {r.score.counts.caution}{" "}
              caution · {r.score.counts.skip} skip · ~{r.score.doableMinutes} min for the clean ones
            </Text>
          </Inline>
          <SectionMessage
            appearance={r.score.verdict === "GO" ? "success" : r.score.verdict === "SKIP" ? "error" : "warning"}
            title={`Verdict: ${r.score.verdict}`}
          >
            <Text>{r.score.reason}</Text>
          </SectionMessage>
          {r.moneyAtRisk && r.moneyAtRisk.length > 0 && (
            <Text>Money the flagged tasks ask for: {r.moneyAtRisk.join(", ")}</Text>
          )}
          {r.deadlines && r.deadlines.length > 0 && (
            <Text>Deadline mentions: {r.deadlines.join(" | ")}</Text>
          )}
          {r.connection && (
            <Stack space="space.050">
              <Heading as="h4">Connection safety — how this page wants you to log in</Heading>
              {r.connection.methods.length === 0 && <Text>Login method: not detected in the page text.</Text>}
              {r.connection.methods.map((m, i) => (
                <Text key={i}>Login: {m.label} — evidence: "{m.evidence}"</Text>
              ))}
              <Text>{r.connection.advice}</Text>
            </Stack>
          )}
          {r.wallet && (
            <Stack space="space.050">
              <Heading as="h4">Wallet safety: {r.wallet.level}</Heading>
              {r.wallet.dangers.map((d, i) => <Text key={i}>{d}</Text>)}
              {r.wallet.checklist.map((c, i) => <Text key={i}>Safe-connect: {c}</Text>)}
            </Stack>
          )}
          {r.trust && (
            <Stack space="space.050">
              <Heading as="h4">Trust signals ({r.trust.stated}/{r.trust.total} stated)</Heading>
              {r.trust.signals.map((x, i) => (
                <Text key={i}>{x.label}: {x.status}{x.evidence ? ` — "${x.evidence}"` : ""}</Text>
              ))}
              <Text>{r.trust.note}</Text>
            </Stack>
          )}
          {r.strength && (
            <Stack space="space.050">
              <Heading as="h4">Trust Strength: {r.strength.score}/100 ({r.strength.label})</Heading>
              <Text>Breakdown: {r.strength.parts.join(" · ")}</Text>
            </Stack>
          )}
          {r.domain && (
            <Stack space="space.050">
              <Heading as="h4">Domain check: {r.domain.host || "pasted text"}</Heading>
              {r.domain.warnings.length === 0 && <Text>No clone-domain pattern detected (not a guarantee).</Text>}
              {r.domain.warnings.map((w, i) => <Text key={i}>{w}</Text>)}
            </Stack>
          )}
          {r.origin && (
            <Stack space="space.050">
              <Heading as="h4">Origin and linked socials</Heading>
              {r.origin.socials.length === 0 && <Text>No linked socials found in the page text.</Text>}
              {r.origin.socials.map((x, i) => <Text key={i}>{x}</Text>)}
              <Text>{r.origin.note}</Text>
              <Text>{r.origin.countryNote}</Text>
            </Stack>
          )}
          {r.contracts && (
            <Stack space="space.050">
              <Heading as="h4">Contracts mentioned</Heading>
              <Text>{r.contracts.note}</Text>
              {r.contracts.evm.map((a, i) => <Text key={i}>EVM {a}</Text>)}
            </Stack>
          )}
          {r.promises && r.promises.length > 0 && (
            <Stack space="space.050">
              <Heading as="h4">Promise timeline</Heading>
              {r.promises.map((x, i) => <Text key={i}>{x}</Text>)}
            </Stack>
          )}
          <Text>How the verdict is decided: {r.score.thresholds}</Text>

          <Heading as="h4">Page-level trap scan</Heading>
          {r.pageFlags.map((f) => (
            <Box key={f.id}>
              <Stack space="space.050">
                <Inline space="space.100" alignBlock="center">
                  <Lozenge appearance={f.status === "detected" ? "removed" : "success"}>
                    {f.status === "detected" ? "TRAP" : "clear"}
                  </Lozenge>
                  <Text>{f.label}</Text>
                </Inline>
                <Text>
                  {f.evidence ? `Evidence: "${f.evidence}"` : "Not detected — no evidence in the page text."}
                </Text>
              </Stack>
            </Box>
          ))}

          <Heading as="h4">Checklist — clean quests, fastest first</Heading>
          {r.checklist.length === 0 && <Text>No clean quests found on this page.</Text>}
          {r.checklist.map((q, i) => (
            <Text key={i}>
              ☐ {q.name} ({q.platform}, ~{q.estMinutes} min, reward: {q.reward || "not stated"})
            </Text>
          ))}

          <Heading as="h4">Skip / caution — with evidence</Heading>
          {r.skipped.length === 0 && <Text>Nothing flagged. Still re-check before connecting a wallet.</Text>}
          {r.skipped.map((q, i) => (
            <Box key={i}>
              <Stack space="space.050">
                <Inline space="space.100" alignBlock="center">
                  <Lozenge appearance={QUEST_APPEARANCE[q.verdict]}>{QUEST_LABEL[q.verdict]}</Lozenge>
                  <Text>{q.flags.map((f) => f.label).join(", ")}</Text>
                </Inline>
                <Text>
                  {q.name} · evidence: "{q.evidence}"
                </Text>
              </Stack>
            </Box>
          ))}

          <Button onClick={() => setShowMarkdown(!showMarkdown)}>
            {showMarkdown ? "Hide markdown report" : "Show markdown report (copy into the issue)"}
          </Button>
          {showMarkdown && <TextArea isReadOnly value={data.markdown} />}
          {issue && issue.issueKey && (
            <Button
              appearance="primary"
              isDisabled={busy || posted === "done"}
              onClick={async () => {
                setPosted("posting");
                try {
                  const res = await invoke("postReport", { markdown: data.markdown });
                  setPosted(res && res.ok ? "done" : `error: ${(res && res.error) || "posting failed"}`);
                } catch (e) {
                  setPosted(`error: ${e.message}`);
                }
              }}
            >
              {posted === "done"
                ? `Report posted to ${issue.issueKey} ✓`
                : posted === "posting"
                  ? "Posting…"
                  : `Post this report as a comment on ${issue.issueKey}`}
            </Button>
          )}
          {issue && issue.issueKey && r.checklist.length > 0 && (
            <Button
              isDisabled={busy || subtasks === "done"}
              onClick={async () => {
                setSubtasks("creating");
                try {
                  const res = await invoke("createSubtasks", { items: r.checklist });
                  setSubtasks(res && res.ok ? "done" : `error: ${(res && res.error) || "creation failed"}`);
                } catch (e) { setSubtasks(`error: ${e.message}`); }
              }}
            >
              {subtasks === "done" ? `Checklist subtasks created under ${issue.issueKey} ✓`
                : subtasks === "creating" ? "Creating subtasks…"
                : `Create ${r.checklist.length} checklist subtasks under ${issue.issueKey}`}
            </Button>
          )}
          {subtasks && subtasks.startsWith("error") && (
            <SectionMessage appearance="warning" title="Could not create subtasks">
              <Text>{subtasks.slice(7)}</Text>
            </SectionMessage>
          )}
          {posted && posted.startsWith("error") && (
            <SectionMessage appearance="warning" title="Could not post the report">
              <Text>{posted.slice(7)} Copy the markdown report above instead.</Text>
            </SectionMessage>
          )}
          <Text>Engine: {r.engine}. Source: {r.source || "pasted text"}.</Text>
        </Stack>
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
