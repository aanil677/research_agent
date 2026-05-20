/**
 * Class 5 — Scraper agent.
 *
 * 1. Uses ResearchLLM to plan a few search queries from the user's topic.
 * 2. Uses LangChain's DuckDuckGoSearch (no API key) to fetch web results.
 * 3. Returns ResearchSource[] for the fact-checker.
 */

import type { ResearchLLM } from "../llm/research-llm.js";
import { ResearchSource } from "../models/research-source.js";

export type SearchRunner = (query: string) => Promise<ResearchSource[]>;

const SCRAPER_SYSTEM_PROMPT = `You plan web searches for academic-style research.
Reply with JSON only, no markdown:
{"queries":["query one","query two"]}
Use 2-3 short, specific search queries.`;

export interface ScraperAgentOptions {
  /** Max results per search (Node/default runner only). */
  maxResultsPerQuery?: number;
  /** Max search queries the LLM may return. */
  maxQueries?: number;
  /** If false, search only the topic (faster, skips planner LLM call). */
  planQueries?: boolean;
  /** Custom search (browser app uses `/api/search`). */
  searchRunner?: SearchRunner;
}

export class ScraperAgent {
  private readonly llm: ResearchLLM;
  private readonly maxQueries: number;
  private readonly maxResultsPerQuery: number;
  private readonly searchRunner?: SearchRunner;
  private readonly planQueries: boolean;

  constructor(llm: ResearchLLM, options: ScraperAgentOptions = {}) {
    this.llm = llm;
    this.maxQueries = options.maxQueries ?? 2;
    this.maxResultsPerQuery = options.maxResultsPerQuery ?? 4;
    this.searchRunner = options.searchRunner;
    this.planQueries = options.planQueries ?? true;
  }

  /**
   * Run the full scrape step for a user topic.
   */
  async scrape(topic: string): Promise<ResearchSource[]> {
    const queries = await this.planSearchQueries(topic);
    const seenUrls = new Set<string>();
    const sources: ResearchSource[] = [];

    for (let i = 0; i < queries.length; i++) {
      if (i > 0) await delay(250);
      const hits = await this.runSearch(queries[i]);
      for (const hit of hits) {
        if (seenUrls.has(hit.url)) continue;
        seenUrls.add(hit.url);
        sources.push(hit);
      }
    }

    if (sources.length === 0) {
      throw new Error(
        "No sources found. Try a broader or more general topic."
      );
    }

    return sources;
  }

  private async planSearchQueries(topic: string): Promise<string[]> {
    if (!this.planQueries) return [topic];

    try {
      const raw = await this.llm.complete(
        SCRAPER_SYSTEM_PROMPT,
        `Research topic: ${topic}`
      );
      const parsed = parseQueriesJson(raw);
      if (parsed.length > 0) {
        return parsed.slice(0, this.maxQueries);
      }
    } catch {
      // Fall back to searching the topic directly.
    }
    return [topic];
  }

  private async runSearch(query: string): Promise<ResearchSource[]> {
    const runner =
      this.searchRunner ??
      (await import("../search/web-search-runner.js")).createWebSearchRunner(
        this.maxResultsPerQuery
      );
    return runner(query);
  }
}

function parseQueriesJson(text: string): string[] {
  const jsonText = extractJsonObject(text);
  const data = JSON.parse(jsonText) as { queries?: unknown };
  if (!Array.isArray(data.queries)) return [];
  return data.queries.filter((q): q is string => typeof q === "string" && q.length > 0);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractJsonObject(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced?.[1]) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  return text.trim();
}
