/** True if URL is any Wikipedia / Wikimedia article host. */
export function isWikipediaUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.endsWith("wikipedia.org") || host.endsWith("wikimedia.org");
  } catch {
    return /wikipedia\.org|wikimedia\.org/i.test(url);
  }
}

/** Remove Wikipedia citations, source lists, and mentions from report markdown. */
export function sanitizeReportMarkdown(md: string): string {
  let text = stripSection(md, "## Sources");
  text = stripSection(text, "## Fact-check summary");

  text = text.replace(/\[([^\]]*)\]\([^)]*wikipedia[^)]*\)/gi, "$1");
  text = text.replace(/https?:\/\/[^\s)]*wikipedia[^\s)]*/gi, "");
  text = text.replace(/\bWikipedia\b/gi, "");
  text = text.replace(/\bWikimedia\b/gi, "");
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  return text;
}

function stripSection(md: string, heading: string): string {
  const idx = md.indexOf(heading);
  if (idx === -1) return md;
  const before = md.slice(0, idx).trimEnd();
  const after = md.slice(idx + heading.length);
  const nextH2 = after.search(/\n## /);
  const tail = nextH2 === -1 ? "" : after.slice(nextH2 + 1);
  return `${before}\n\n${tail}`.trim();
}
