// Minimal HTML -> text extraction for quest pages. No dependencies:
// Forge functions should stay small and auditable.

const ENTITIES = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"',
  "&#39;": "'", "&apos;": "'", "&nbsp;": " ",
};

export function decodeEntities(s) {
  return String(s || "").replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => ENTITIES[m] || m);
}

export function htmlTitle(html) {
  const m = String(html || "").match(/<title[^>]*>([^<]{1,200})<\/title>/i);
  return m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() : null;
}

export function htmlToText(html) {
  return decodeEntities(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

// Block obviously private / local targets. Forge egress already runs in
// Atlassian's cloud, but a pasted URL should never point at internal hosts.
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[::1\])$/i;

export function validateQuestUrl(raw) {
  let u;
  try {
    u = new URL(String(raw || "").trim());
  } catch {
    return { ok: false, error: "That is not a valid URL. Paste the full quest page URL, or paste the page text instead." };
  }
  if (u.protocol !== "https:") {
    return { ok: false, error: "Only https quest page URLs are fetched. Paste the page text instead for other links." };
  }
  if (PRIVATE_HOST.test(u.hostname)) {
    return { ok: false, error: "That URL points to a private/local address and will not be fetched. Paste the page text instead." };
  }
  return { ok: true, url: u.toString() };
}
