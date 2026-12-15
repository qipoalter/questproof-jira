// QuestProof deterministic rules engine.
// Honesty rules: every risk flag carries a quoted evidence snippet from the
// page text. No evidence => "not detected", never "safe".

const RISK_PATTERNS = [
  { id: "deposit", label: "Deposit required", severity: "high",
    re: /\b(deposit|stake|staking|lock(?:ing)? (?:up )?(?:funds|tokens?|usdt|eth|sol)|fund your (?:wallet|account)|minimum (?:deposit|balance)|top ?up)\b/i },
  { id: "paid", label: "Payment required", severity: "high",
    re: /\b(pay(?:ment)? (?:of|fee|\$)|purchase|buy (?:the|a|an|tokens?)|paid (?:plan|subscription|tier)|subscription fee|mint price|entry fee|\$\s?\d+(?:\.\d+)?\s*(?:fee|to (?:join|enter|unlock)))\b/i },
  { id: "kyc", label: "Identity KYC required", severity: "high",
    re: /\b(kyc|identity verification|verify your identity|passport|government(?:-issued)? id|driver'?s license|selfie verification|facial recognition)\b/i },
  { id: "wallet-risk", label: "Risky wallet action", severity: "medium",
    re: /\b(connect (?:your )?wallet|sign (?:the|a) (?:transaction|message)|approve (?:the )?(?:contract|spending|token)|seed phrase|private key|import your wallet)\b/i },
  { id: "share-spam", label: "Share / spam task", severity: "low",
    re: /\b(share (?:on|to) (?:x|twitter|telegram)|retweet|repost|quote (?:tweet|post)|spam|post about us)\b/i },
  { id: "referral-only", label: "Referral-gated reward", severity: "medium",
    re: /\b(invite (?:\d+ )?friends?|refer (?:\d+ )?friends?|referral (?:required|only|link)|recruit)\b/i },
  { id: "upfront-fee", label: "Upfront / processing fee", severity: "high",
    re: /\b(processing fee|activation fee|application fee|registration fee|handling fee|pay (?:a )?(?:small )?fee|gift cards?|wire transfer|crypto payment only)\b/i },
  { id: "guaranteed-return", label: "Guaranteed-return claim", severity: "medium",
    re: /\b(guaranteed (?:returns?|profit|income|rewards?)|risk[- ]free (?:profit|returns?)|double your (?:money|points|investment)|\d+x (?:returns?|profit))\b/i },
  { id: "urgency", label: "Urgency / pressure tactic", severity: "low",
    re: /\b(act now|limited (?:time|spots?|slots?)|only \d+ (?:spots?|slots?|left)|offer expires|last chance|hurry)\b/i },
  { id: "off-platform", label: "Move off-platform", severity: "medium",
    re: /\b(contact (?:us|me) (?:on|via) (?:whatsapp|telegram|signal)|message (?:us|me) on (?:whatsapp|telegram)|continue (?:on|via) (?:whatsapp|telegram)|dm (?:us|me) (?:on|to))\b/i },
  { id: "document-request", label: "Sensitive document request", severity: "high",
    re: /\b(bank statements?|tax (?:id|identification)|company registration (?:documents?|certificate)|utility bill|proof of address|upload your (?:passport|id|documents?))\b/i },
  { id: "subscription-trap", label: "Subscription / card trap", severity: "medium",
    re: /\b(auto[- ]?renew|card required (?:for|to start)|free trial.*(?:card|payment)|cancel anytime.*(?:fee|charge)|recurring (?:charge|billing))\b/i },
  { id: "credential-request", label: "Password / credential request", severity: "high",
    re: /\b(enter your (?:password|pin|otp|verification code)|share your (?:password|otp|code)|login with your (?:bank|email) password|send (?:us )?your (?:password|otp|code))\b/i },
  { id: "wallet-permission", label: "Broad wallet permission", severity: "high",
    re: /\b(approve (?:unlimited|spending|all tokens?)|unlimited (?:approval|allowance|spending)|set approval for all|sign (?:a )?blank|permit2|delegate (?:your )?wallet)\b/i },
  { id: "data-collection", label: "Personal data collection", severity: "medium",
    re: /\b(collect (?:your )?personal (?:data|information)|share your data with (?:partners|third parties)|sell (?:your )?data|track(?:ing)? (?:cookies|pixels)|access your (?:contacts|files|photos|location))\b/i },
  { id: "permission-request", label: "Device permission request", severity: "medium",
    re: /\b(allow (?:access to )?(?:your )?(?:camera|microphone|contacts|files|location|notifications)|enable (?:camera|microphone|location) access|grant (?:all )?permissions?)\b/i },
  { id: "drain-risk", label: "Wallet drain pattern", severity: "high",
    re: /\b(import your (?:wallet|seed)|enter your (?:seed phrase|private key|recovery phrase)|validate your wallet|sync your wallet|rectify|claim (?:your )?(?:airdrop|reward) by (?:connecting|signing)|pay (?:a )?(?:gas|claim) fee to (?:claim|receive)|send (?:eth|sol|usdt) to (?:verify|activate|claim))\b/i },
  { id: "blind-signing", label: "Blind signing request", severity: "high",
    re: /\b(sign (?:the|this) (?:typed data|permit|message) to (?:claim|activate|verify)|blind sign|sign without (?:reading|reviewing))\b/i },
  { id: "download-risk", label: "Risky download", severity: "medium",
    re: /\b(download (?:the|our) (?:apk|app|extension|software)|install (?:the|our) (?:apk|extension|app)|\.apk\b|\.exe\b|sideload)\b/i },
];

const ACTION_RE = /\b(follow|join|like|retweet|repost|share|comment|subscribe|visit|complete|claim|mint|swap|trade|bridge|stake|deposit|invite|refer|verify|connect|sign|download|install|register|sign ?up|create|post|vote|play|test|submit|fill|watch|read|answer|quiz|check ?in|daily|pay|upload|contact|apply|join the waitlist)\b/i;

const PLATFORMS = [
  ["X / Twitter", /\b(twitter|\bx\.com\b|tweet)\b/i],
  ["Discord", /\bdiscord\b/i],
  ["Telegram", /\btelegram\b/i],
  ["YouTube", /\byoutube\b/i],
  ["Galxe", /\bgalxe\b/i],
  ["Zealy", /\bzealy\b/i],
  ["GitHub", /\bgithub\b/i],
  ["Website", /\b(website|web ?app|platform|dashboard)\b/i],
];

function cleanLines(text) {
  return String(text || "")
    .split(/\r?\n|(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 8 && s.length <= 300);
}

function rewardOf(line) {
  const m = line.match(/(\d[\d,.]*)\s*(points?|pts|xp|tokens?|usdt|usdc|\$|usd|credits?)/i)
    || line.match(/\$\s*(\d[\d,.]*)/);
  if (!m) return null;
  return m[0].trim();
}

function minutesOf(line) {
  if (/\b(daily|every day|streak)\b/i.test(line)) return 5;
  if (/\b(swap|trade|bridge|mint|stake|deposit|kyc|verify your identity)\b/i.test(line)) return 10;
  if (/\b(join|follow|like|retweet|repost|subscribe|visit|watch|read)\b/i.test(line)) return 2;
  if (/\b(quiz|answer|fill|submit|create|post|comment|download|install|register|sign ?up)\b/i.test(line)) return 5;
  return 3;
}

function platformOf(line) {
  for (const [name, re] of PLATFORMS) if (re.test(line)) return name;
  return "Not stated on page";
}

export function extractQuests(text) {
  const lines = cleanLines(text);
  const seen = new Set();
  const quests = [];
  for (const line of lines) {
    if (!ACTION_RE.test(line)) continue;
    // Skip pure marketing sentences without an imperative-ish action start or task marker.
    const looksLikeTask = /^([\-*•\d.)\s]*)?(follow|join|like|retweet|repost|share|comment|subscribe|visit|complete|claim|mint|swap|trade|bridge|stake|deposit|invite|refer|verify|connect|sign|download|install|register|create|post|vote|play|test|submit|fill|watch|read|answer|check|pay|upload|contact|apply)/i.test(line)
      || /\b(task|quest|mission|step \d|earn|reward|points?)\b/i.test(line);
    if (!looksLikeTask) continue;
    const key = line.toLowerCase().slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);
    quests.push({
      name: line.replace(/^[\-*•\d.)\s]+/, "").slice(0, 120),
      action: (line.match(ACTION_RE) || ["task"])[0].toLowerCase(),
      platform: platformOf(line),
      estMinutes: minutesOf(line),
      reward: rewardOf(line), // null = not stated, never invented
      evidence: line,
    });
    if (quests.length >= 40) break;
  }
  return quests;
}

// Negated mentions ("no purchase needed", "deposit not required") are not traps.
const NEGATED = /\b(no|not|never|without|free of)\b[^.]{0,40}\b(purchase|payment|deposit|kyc|fee|paid|stake|required|needed)\b|\b(purchase|payment|deposit|kyc|fee)\b[^.]{0,20}\b(not required|not needed|isn't required)\b/i;
const isTrapLine = (p, l) => p.re.test(l) && !NEGATED.test(l);

export function flagRisks(text, quests) {
  const lines = cleanLines(text);
  const pageFlags = [];
  for (const p of RISK_PATTERNS) {
    const hit = lines.find((l) => isTrapLine(p, l));
    pageFlags.push({
      id: p.id, label: p.label, severity: p.severity,
      status: hit ? "detected" : "not detected",
      evidence: hit || null,
    });
  }
  for (const q of quests) {
    q.flags = RISK_PATTERNS
      .filter((p) => isTrapLine(p, q.evidence))
      .map((p) => ({ id: p.id, label: p.label, severity: p.severity, evidence: q.evidence }));
    q.verdict = q.flags.some((f) => f.severity === "high") ? "skip"
      : q.flags.length ? "caution" : "do";
  }
  return pageFlags;
}

export function score(quests, pageFlags, policy = "free-only") {
  const doable = quests.filter((q) => q.verdict === "do");
  const caution = quests.filter((q) => q.verdict === "caution");
  const skip = quests.filter((q) => q.verdict === "skip");
  const totalMinutes = quests.reduce((a, q) => a + q.estMinutes, 0);
  const doableMinutes = doable.reduce((a, q) => a + q.estMinutes, 0);
  const highFlags = pageFlags.filter((f) => f.status === "detected" && f.severity === "high");
  const rewardsStated = quests.filter((q) => q.reward).length;

  // Deterministic verdict with visible thresholds (shown in UI).
  let verdict, reason;
  if (quests.length === 0) {
    verdict = "CAUTION";
    reason = "No structured quests could be extracted from this page text. Paste the quest list text manually to re-check.";
  } else if (doable.length === 0) {
    verdict = "SKIP";
    reason = "Every extracted quest carries a risk flag; none can be done free and clean.";
  } else if (highFlags.length > 0 && doable.length < quests.length / 2) {
    verdict = "SKIP";
    reason = `Page-level trap detected (${highFlags.map((f) => f.label).join(", ")}) and fewer than half the quests are clean.`;
  } else if (policy === "strict" && pageFlags.some((f) => f.status === "detected")) {
    verdict = "SKIP";
    reason = "Strict team policy: any detected trap flag fails the page, even when some tasks are clean.";
  } else if (policy === "balanced" && highFlags.length === 0) {
    verdict = caution.length ? "CAUTION" : "GO";
    reason = caution.length ? "Balanced policy: no high-severity trap; review caution tasks before committing." : "Balanced policy: no trap detected in the page text.";
  } else if (highFlags.length > 0 || caution.length > doable.length) {
    verdict = "CAUTION";
    reason = "Some quests are clean, but trap flags are present. Do only the checklist below, skip the flagged quests.";
  } else {
    verdict = "GO";
    reason = "No high-severity trap detected in the page text and most quests are clean. 'Not detected' is not a guarantee — re-check before connecting a wallet.";
  }
  return {
    verdict, reason,
    counts: { total: quests.length, do: doable.length, caution: caution.length, skip: skip.length },
    totalMinutes, doableMinutes, rewardsStated,
    thresholds: "SKIP if 0 clean quests, or a high-severity trap is detected and <50% of quests are clean. CAUTION if any high trap is detected or caution quests outnumber clean ones. Otherwise GO.",
  };
}

// Money amounts mentioned inside flagged lines: what the page asks you to risk.
export function moneyAtRisk(quests) {
  const amounts = [];
  for (const q of quests) {
    if (q.verdict === "do") continue;
    for (const m of q.evidence.matchAll(/(?:\$|usd|usdt|usdc|eth|sol)\s?\d[\d,.]*|\d[\d,.]*\s?(?:usdt|usdc|eth|sol|usd|dollars?)/gi)) {
      amounts.push(m[0].trim());
    }
  }
  return [...new Set(amounts)].slice(0, 8);
}

// How does this page want you to connect, and what could it take?
export function connectionProfile(text) {
  const lines = cleanLines(text);
  const find = (re) => lines.find((l) => re.test(l)) || null;
  const methods = [];
  const checks = [
    ["Google sign-in", /\b(continue|sign in|log ?in) with google\b/i],
    ["Apple sign-in", /\b(continue|sign in|log ?in) with apple\b/i],
    ["Email + password", /\b(create (?:an )?account|sign up) with (?:your )?email|email and password\b/i],
    ["Email code / magic link", /\b(magic link|code (?:sent )?to your email|email verification code)\b/i],
    ["Wallet connect", /\bconnect (?:your )?wallet\b/i],
    ["Social login (X/Discord/Telegram)", /\b(continue|sign in|log ?in|connect) (?:with|via) (?:x|twitter|discord|telegram)\b/i],
  ];
  for (const [label, re] of checks) { const e = find(re); if (e) methods.push({ label, evidence: e }); }
  const advice = methods.length
    ? "Prefer official OAuth (Google/Apple) or email code over typing a password into an unknown page. Never share OTP codes, passwords, seed phrases, or approve unlimited wallet spending."
    : "No login method detected in the page text. If the page asks you to log in, prefer official OAuth or email code, and never share OTP codes, passwords, or seed phrases.";
  return { methods, advice };
}

// Wallet-connect safety: what connecting/signing here could drain.
export function walletSafety(text, pageFlags) {
  const ids = new Set(pageFlags.filter((f) => f.status === "detected").map((f) => f.id));
  const dangers = [];
  if (ids.has("drain-risk")) dangers.push("Drain pattern detected: never import a seed phrase/private key, never pay a fee to claim, never send crypto to verify.");
  if (ids.has("wallet-permission")) dangers.push("Broad permission detected: unlimited approval or set-approval-for-all can let a contract move your tokens later.");
  if (ids.has("blind-signing")) dangers.push("Blind signing detected: a signed permit/message can authorize transfers without a normal transaction popup.");
  if (ids.has("wallet-risk")) dangers.push("Wallet connect/sign requested: check the exact site domain and what the wallet popup asks before approving.");
  const level = dangers.some((d) => d.startsWith("Drain") || d.startsWith("Broad") || d.startsWith("Blind"))
    ? "HIGH RISK — do not connect your main wallet"
    : dangers.length ? "CAUTION — burner wallet only"
    : "No wallet danger detected in page text (not a guarantee)";
  return { level, dangers,
    checklist: [
      "Use a fresh burner wallet with no main funds for unknown pages.",
      "Read the wallet popup: spender, amount, and chain must match what you expect.",
      "Reject unlimited approvals; approve the smallest amount, then revoke after use.",
      "Never type seed phrase/private key/OTP into any page, ever.",
    ] };
}

// Trust signals: a new site is not automatically a scam. Show what
// transparency evidence exists; absence is "not stated", never proof of fraud.
export function trustProfile(text) {
  const lines = cleanLines(text);
  const checks = [
    ["Team / company named", /\b(our team|founded by|team members?|about us|company)\b/i],
    ["Contact channel stated", /\b(contact (?:us|support)|support@|help cent(?:er|re))\b/i],
    ["Docs / whitepaper", /\b(documentation|whitepaper|docs\.|developer docs|roadmap)\b/i],
    ["Terms / privacy linked", /\b(terms of service|privacy policy|terms and conditions)\b/i],
    ["Audit / security review", /\b(audited by|security audit|audit report|bug bounty)\b/i],
    ["Contract / source public", /\b(open source|github\.com|verified contract|contract address)\b/i],
  ];
  const signals = checks.map(([label, re]) => {
    const e = lines.find((l) => re.test(l)) || null;
    return { label, status: e ? "stated" : "not stated", evidence: e };
  });
  const stated = signals.filter((x) => x.status === "stated").length;
  return { signals, stated, total: signals.length,
    note: "A new website or small portfolio is not proof of a scam, and an old one is not proof of safety. Judge by trap evidence plus transparency: who is behind it, can you contact them, are terms/docs/audits public, and does it ask for money, documents, or wallet permissions before delivering value?" };
}

const BRANDS = [["binance","binance.com"],["coinbase","coinbase.com"],["metamask","metamask.io"],["opensea","opensea.io"],["uniswap","uniswap.org"],["pancakeswap","pancakeswap.finance"],["ledger","ledger.com"],["trezor","trezor.io"],["phantom","phantom.app"],["trustwallet","trustwallet.com"],["galxe","galxe.com"],["zealy","zealy.io"],["atlassian","atlassian.com"],["jira","atlassian.com"],["google","google.com"],["paypal","paypal.com"]];
export function domainProfile(source) {
  const out = { host: null, warnings: [] };
  try {
    const u = new URL(source); out.host = u.hostname;
    const h = u.hostname.toLowerCase();
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) out.warnings.push("Host is a raw IP address, hiding who runs the page.");
    if (/(bit\.ly|tinyurl\.com|t\.co|goo\.gl|rb\.gy|cutt\.ly)$/.test(h)) out.warnings.push("Shortened link: the real destination is hidden until clicked.");
    if (h.split(".").length >= 4) out.warnings.push("Many subdomains: a brand name in front does not make the domain official.");
    if (/(claim|airdrop|rewards?|bonus|verify|official|support|free-)/.test(h)) out.warnings.push("Bait word in domain (claim/airdrop/reward/verify/official): classic clone-domain pattern.");
    if (/xn--/.test(h)) out.warnings.push("Punycode domain: lookalike characters may imitate a real brand.");
    for (const [brand, official] of BRANDS) {
      if (h.includes(brand) && !h.endsWith(official)) out.warnings.push(`Domain contains "${brand}" but is not the official ${official} — possible clone domain.`);
    }
  } catch { out.warnings.push("Source is pasted text, so no domain could be checked."); }
  return out;
}

export function originProfile(text, source) {
  const lines = cleanLines(text);
  const socials = [];
  for (const m of String(text).matchAll(/https?:\/\/(?:www\.)?(x\.com|twitter\.com|discord\.gg|discord\.com|t\.me|youtube\.com|github\.com|linkedin\.com)\/[^\s)"']+/gi)) {
    socials.push(m[0]);
  }
  const country = lines.find((l) => /\b(based in|headquartered in|registered in|located in)\b/i.test(l)) || null;
  let tld = null; try { tld = new URL(source).hostname.split(".").pop(); } catch {}
  return { socials: [...new Set(socials)].slice(0, 10), countryEvidence: country, tld,
    note: socials.length ? "Linked socials above are the accounts this page itself points to; verify the handle spelling before trusting announcements."
      : "No linked social accounts found in the page text. An 'official' page with no linked socials is a signal to verify elsewhere.",
    countryNote: country ? "Country/company origin as stated on the page (self-claimed, not independently verified)."
      : "Country of origin not stated on the page; domain registrant data is usually privacy-hidden, so origin cannot be proven from the link alone." };
}

export function trustStrength(pageFlags, trust, wallet) {
  let score = 55; const parts = ["Base 55"];
  const sev = { high: -12, medium: -6, low: -3 };
  for (const f of pageFlags.filter((x) => x.status === "detected")) { score += sev[f.severity] || -3; parts.push(`${f.label} ${sev[f.severity] || -3}`); }
  const bonus = trust.stated * 5; score += bonus; if (bonus) parts.push(`Transparency signals +${bonus}`);
  if (wallet.level.startsWith("HIGH")) { score -= 15; parts.push("Wallet HIGH RISK -15"); }
  score = Math.max(0, Math.min(100, score));
  return { score, parts, label: score >= 75 ? "Strong" : score >= 50 ? "Mixed" : score >= 30 ? "Weak" : "Very weak" };
}

export function contractProfile(text) {
  const addrs = [...new Set([...String(text).matchAll(/\b0x[a-fA-F0-9]{40}\b/g)].map((m) => m[0]))].slice(0, 10);
  const sols = [...new Set([...String(text).matchAll(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g)].map((m) => m[0]).filter((a) => /[A-Z]/.test(a) && /[a-z]/.test(a)))].slice(0, 5);
  return { evm: addrs, solanaLike: sols,
    note: addrs.length || sols.length ? "Contract/wallet addresses mentioned on the page. Verify each on a block explorer before approving anything; an unnamed spender in the wallet popup is a stop sign."
      : "No contract addresses mentioned in the page text." };
}

export function promiseTimeline(text) {
  return cleanLines(text).filter((l) => /\b(snapshot|payout|distribution|deadline|ends?|closes?|expires?|launch(?:es)? on|by \d|on \d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|q[1-4] 20\d\d)\b/i.test(l)).slice(0, 6);
}

export function deadlineMentions(text) {
  return cleanLines(text)
    .filter((l) => /\b(deadline|ends? (?:on|at)|closes? (?:on|at)|expires? (?:on|at)|until \d|by \d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i.test(l))
    .slice(0, 3);
}

export function analyzeText(text, meta = {}) {
  const quests = extractQuests(text);
  const pageFlags = flagRisks(text, quests);
  const s = score(quests, pageFlags, meta.policy || "free-only");
  const checklist = quests.filter((q) => q.verdict === "do")
    .sort((a, b) => a.estMinutes - b.estMinutes);
  const skipped = quests.filter((q) => q.verdict !== "do");
  const result = { ...meta, quests, pageFlags, score: s, checklist, skipped, moneyAtRisk: moneyAtRisk(quests), deadlines: deadlineMentions(text), connection: connectionProfile(text), wallet: walletSafety(text, pageFlags), trust: trustProfile(text),
    domain: domainProfile(meta.source || ""), origin: originProfile(text, meta.source || ""),
    contracts: contractProfile(text), promises: promiseTimeline(text) };
  result.strength = trustStrength(pageFlags, result.trust, result.wallet);
  return result;
}

export function toMarkdown(r) {
  const lines = [
    `# QuestProof report — ${r.title || r.source || "pasted text"}`,
    ``,
    `**Verdict: ${r.score.verdict}** — ${r.score.reason}`,
    `Quests: ${r.score.counts.total} total · ${r.score.counts.do} clean · ${r.score.counts.caution} caution · ${r.score.counts.skip} skip · ~${r.score.doableMinutes} min for clean quests`,
    ``,
    `## Checklist (clean quests, fastest first)`,
    ...(r.checklist.length
      ? r.checklist.map((q) => `- [ ] ${q.name} (${q.platform}, ~${q.estMinutes} min, reward: ${q.reward || "not stated"})`)
      : ["- (none)"]),
    ``,
    `## Skip / caution`,
    ...(r.skipped.length
      ? r.skipped.map((q) => `- ${q.name} — ${q.flags.map((f) => f.label).join(", ")} · evidence: "${q.evidence}"`)
      : ["- (none)"]),
    ``,
    ...(r.moneyAtRisk && r.moneyAtRisk.length ? [`Money the flagged tasks ask for: ${r.moneyAtRisk.join(", ")}`, ``] : []),
    ...(r.deadlines && r.deadlines.length ? [`Deadline mentions: ${r.deadlines.join(" | ")}`, ``] : []),
    ...(r.connection ? [`## Connection safety`, ...(r.connection.methods.length ? r.connection.methods.map((m) => `- Login: ${m.label} — "${m.evidence}"`) : ["- Login method: not detected in page text"]), `- ${r.connection.advice}`, ``] : []),
    ...(r.wallet ? [`## Wallet safety: ${r.wallet.level}`, ...r.wallet.dangers.map((d) => `- ${d}`), ...r.wallet.checklist.map((c) => `- Safe-connect: ${c}`), ``] : []),
    ...(r.trust ? [`## Trust signals (${r.trust.stated}/${r.trust.total} stated)`, ...r.trust.signals.map((x) => `- ${x.label}: ${x.status}${x.evidence ? ` — "${x.evidence}"` : ""}`), `- ${r.trust.note}`, ``] : []),
    ...(r.strength ? [`## Trust Strength: ${r.strength.score}/100 (${r.strength.label})`, `- Breakdown: ${r.strength.parts.join(" · ")}`, ``] : []),
    ...(r.domain ? [`## Domain check: ${r.domain.host || "pasted text"}`, ...(r.domain.warnings.length ? r.domain.warnings.map((w) => `- ${w}`) : ["- No clone-domain pattern detected (not a guarantee)."]), ``] : []),
    ...(r.origin ? [`## Origin & linked socials`, ...(r.origin.socials.length ? r.origin.socials.map((x) => `- ${x}`) : ["- No linked socials found in page text"]), `- ${r.origin.note}`, `- ${r.origin.countryNote}`, ``] : []),
    ...(r.contracts ? [`## Contracts mentioned`, `- ${r.contracts.note}`, ...r.contracts.evm.map((a) => `- EVM ${a}`), ``] : []),
    ...(r.promises && r.promises.length ? [`## Promise timeline`, ...r.promises.map((x) => `- ${x}`), ``] : []),
    `## Page-level trap scan`,
    ...r.pageFlags.map((f) => `- ${f.label}: ${f.status}${f.evidence ? ` — "${f.evidence}"` : ""}`),
    ``,
    `_Engine: ${r.engine || "deterministic rules"}. "Not detected" means no evidence in the page text, not a safety guarantee._`,
  ];
  return lines.join("\n");
}
