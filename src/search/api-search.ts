import { ResearchSource } from "../models/research-source.js";
import type { SearchRunner } from "../agents/scraper-agent.js";

interface SearchHit {
  title: string;
  link: string;
  snippet: string;
}

/** Browser-friendly search via Vite dev/preview server `/api/search`. */
export const apiSearchRunner: SearchRunner = async (query) => {
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  if (!res.ok) {
    let detail = "";
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) detail = `: ${err.error}`;
    } catch {
      /* ignore */
    }
    throw new Error(`Search failed (${res.status})${detail}`);
  }
  const hits = (await res.json()) as SearchHit[];
  return hits.map(
    (h) =>
      new ResearchSource({
        url: h.link,
        title: h.title,
        snippet: h.snippet ?? "",
      })
  );
};
