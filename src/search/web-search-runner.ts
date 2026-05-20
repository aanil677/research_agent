import { ResearchSource } from "../models/research-source.js";
import type { SearchRunner } from "../agents/scraper-agent.js";

interface WikiSearchResponse {
  query?: {
    search?: Array<{
      title: string;
      snippet: string;
    }>;
  };
}

interface DdgTopic {
  FirstURL?: string;
  Text?: string;
  Topics?: DdgTopic[];
}

interface DdgInstantResponse {
  Abstract?: string;
  AbstractText?: string;
  AbstractURL?: string;
  Heading?: string;
  RelatedTopics?: DdgTopic[];
}

const WIKI_USER_AGENT =
  "ResearchAgenticWorkflow/0.1 (education; contact: local-dev)";

/** Wikipedia + DuckDuckGo instant API (no scrape, avoids DDG rate blocks). */
export function createWebSearchRunner(maxResults = 5): SearchRunner {
  return async (query: string) => {
    const seen = new Set<string>();
    const sources: ResearchSource[] = [];

    const add = (url: string, title: string, snippet: string) => {
      if (!url || !title || seen.has(url)) return;
      if (url.includes("duckduckgo.com/c/")) return;
      seen.add(url);
      sources.push(
        new ResearchSource({
          url,
          title,
          snippet: stripHtml(snippet).slice(0, 500),
        })
      );
    };

    const [wikiHits, ddgHits] = await Promise.all([
      searchWikipedia(query, maxResults).catch(() => []),
      searchDdgInstant(query).catch(() => []),
    ]);

    for (const hit of wikiHits) add(hit.url, hit.title, hit.snippet);
    for (const hit of ddgHits) add(hit.url, hit.title, hit.snippet);

    return sources.slice(0, maxResults * 2);
  };
}

async function searchWikipedia(
  query: string,
  limit: number
): Promise<Array<{ url: string; title: string; snippet: string }>> {
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: String(limit),
    format: "json",
    utf8: "1",
  });

  const res = await fetch(
    `https://en.wikipedia.org/w/api.php?${params.toString()}`,
    { headers: { "User-Agent": WIKI_USER_AGENT } }
  );
  if (!res.ok) return [];

  const data = (await res.json()) as WikiSearchResponse;
  const items = data.query?.search ?? [];

  return items.map((item) => ({
    title: item.title,
    snippet: item.snippet,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replaceAll(" ", "_"))}`,
  }));
}

async function searchDdgInstant(
  query: string
): Promise<Array<{ url: string; title: string; snippet: string }>> {
  const params = new URLSearchParams({
    q: query,
    format: "json",
    no_html: "1",
    skip_disambig: "1",
  });

  const res = await fetch(`https://api.duckduckgo.com/?${params.toString()}`);
  if (!res.ok) return [];

  const data = (await res.json()) as DdgInstantResponse;
  const hits: Array<{ url: string; title: string; snippet: string }> = [];

  if (data.AbstractURL && data.AbstractText) {
    hits.push({
      url: data.AbstractURL,
      title: data.Heading || query,
      snippet: data.AbstractText,
    });
  }

  collectDdgTopics(data.RelatedTopics ?? [], hits);
  return hits;
}

function collectDdgTopics(
  topics: DdgTopic[],
  out: Array<{ url: string; title: string; snippet: string }>
): void {
  for (const topic of topics) {
    if (topic.Topics) {
      collectDdgTopics(topic.Topics, out);
      continue;
    }
    if (topic.FirstURL && topic.Text) {
      out.push({
        url: topic.FirstURL,
        title: topic.Text.split(" - ")[0] ?? topic.Text,
        snippet: topic.Text,
      });
    }
  }
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}
