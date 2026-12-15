// Jira integration helpers — pure functions, unit-tested.
// Turns an issue's ADF description into text + quest links, and a markdown
// report into an ADF comment body, so the verdict lands in the issue itself.

export function adfToText(node) {
  if (!node || typeof node !== "object") return "";
  if (node.type === "text") return node.text || "";
  if (node.type === "hardBreak") return "\n";
  const inner = (node.content || []).map(adfToText).join("");
  const block = ["paragraph", "heading", "listItem", "blockquote", "codeBlock"].includes(node.type);
  return block ? inner + "\n" : inner;
}

export function extractUrls(text) {
  const found = String(text || "").match(/https:\/\/[^\s<>"')\]]+/g) || [];
  const clean = found.map((u) => u.replace(/[.,;:!?]+$/, ""));
  return [...new Set(clean)].slice(0, 10);
}

const para = (text) => ({
  type: "paragraph",
  content: text ? [{ type: "text", text }] : [],
});
const heading = (level, text) => ({
  type: "heading",
  attrs: { level },
  content: [{ type: "text", text }],
});

// Markdown report -> ADF. Headings and checklist lines become real ADF
// structure; **bold** markers are stripped (text stays readable as-is).
export function markdownToAdf(markdown) {
  const content = [];
  for (const raw of String(markdown || "").split("\n")) {
    const line = raw.replace(/\*\*/g, "").trimEnd();
    if (!line.trim()) continue;
    if (line.startsWith("# ")) content.push(heading(2, line.slice(2)));
    else if (line.startsWith("## ")) content.push(heading(3, line.slice(3)));
    else content.push(para(line));
    if (content.length >= 200) break;
  }
  if (!content.length) content.push(para("QuestProof report"));
  return { type: "doc", version: 1, content };
}
