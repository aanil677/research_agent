/**
 * Class 6 — Fact-checker agent.
 */

import type { ResearchLLM } from "../llm/research-llm.js";
import { ResearchSource } from "../models/research-source.js";
import {
  VerifiedClaim,
  type VerifiedClaimData,
  type VerificationStatus,
} from "../models/verified-claim.js";

const FACT_CHECKER_SYSTEM_PROMPT = `You are a research fact-checker. Extract 4-6 factual claims about the topic from the sources.

Reply with ONLY valid JSON (no markdown):
{"claims":[{"claim":"statement","status":"supported","explanation":"brief reason","supportingSourceUrls":["exact url from sources"]}]}

status: supported | partially_supported | unsupported | conflicting | unverifiable
Use exact URLs copied from the Sources list for supportingSourceUrls.`;

const VALID_STATUSES = new Set<VerificationStatus>([
  "supported",
  "partially_supported",
  "unsupported",
  "conflicting",
  "unverifiable",
]);

const STATUS_ALIASES: Record<string, VerificationStatus> = {
  supported: "supported",
  partially_supported: "partially_supported",
  partial: "partially_supported",
  partiallysupported: "partially_supported",
  unsupported: "unsupported",
  not_supported: "unsupported",
  conflicting: "conflicting",
  conflict: "conflicting",
  unverifiable: "unverifiable",
  unknown: "unverifiable",
  mixed: "partially_supported",
};

export interface FactCheckerAgentOptions {
  maxClaims?: number;
}

export class FactCheckerAgent {
  private readonly llm: ResearchLLM;
  private readonly maxClaims: number;

  constructor(llm: ResearchLLM, options: FactCheckerAgentOptions = {}) {
    this.llm = llm;
    this.maxClaims = options.maxClaims ?? 6;
  }

  async factCheck(
    topic: string,
    sources: ResearchSource[]
  ): Promise<VerifiedClaim[]> {
    if (sources.length === 0) return [];

    const sourceUrls = sources.map((s) => s.url);
    const raw = await this.llm.complete(
      FACT_CHECKER_SYSTEM_PROMPT,
      formatFactCheckPrompt(topic, sources)
    );

    let parsed = parseClaimsJson(raw, sourceUrls);
    if (parsed.length === 0) {
      parsed = buildFallbackClaims(topic, sources);
    }

    return parsed.slice(0, this.maxClaims).map((c) => new VerifiedClaim(c));
  }
}

function formatFactCheckPrompt(
  topic: string,
  sources: ResearchSource[]
): string {
  const sourceBlocks = sources
    .map(
      (s, i) =>
        `[${i + 1}] URL: ${s.url}\nTitle: ${s.title}\nSnippet: ${s.snippet}`
    )
    .join("\n\n");

  return `Topic: ${topic}\n\nSources:\n${sourceBlocks}`;
}

function buildFallbackClaims(
  topic: string,
  sources: ResearchSource[]
): VerifiedClaimData[] {
  return sources.slice(0, 6).map((s, i) => ({
    claim: `${s.title} provides information relevant to "${topic}".`,
    status: "partially_supported" as VerificationStatus,
    explanation:
      "Derived from source snippet (model JSON was unavailable).",
    supportingSourceUrls: [s.url],
  }));
}

interface RawClaim {
  claim?: string;
  status?: string;
  explanation?: string;
  supportingSourceUrls?: unknown;
  sources?: unknown;
  source_urls?: unknown;
}

function parseClaimsJson(text: string, sourceUrls: string[]): VerifiedClaimData[] {
  const attempts = [text, extractJsonObject(text)];
  for (const attempt of attempts) {
    try {
      const data = JSON.parse(attempt) as unknown;
      const items = extractClaimArray(data);
      const results: VerifiedClaimData[] = [];
      for (const item of items) {
        const claim = normalizeClaim(item as RawClaim, sourceUrls);
        if (claim) results.push(claim);
      }
      if (results.length > 0) return results;
    } catch {
      /* try next */
    }
  }
  return [];
}

function extractClaimArray(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.claims)) return obj.claims;
    if (Array.isArray(obj.verified_claims)) return obj.verified_claims;
  }
  return [];
}

function normalizeClaim(
  raw: RawClaim,
  sourceUrls: string[]
): VerifiedClaimData | null {
  if (!raw.claim || typeof raw.claim !== "string") return null;

  const status = normalizeStatus(raw.status);
  if (!status) return null;

  const explanation =
    typeof raw.explanation === "string" && raw.explanation.trim()
      ? raw.explanation.trim()
      : "No explanation provided.";

  const urlList = resolveSourceUrls(
    raw.supportingSourceUrls ?? raw.sources ?? raw.source_urls,
    sourceUrls
  );

  return {
    claim: raw.claim.trim(),
    status,
    explanation,
    supportingSourceUrls: urlList.length > 0 ? urlList : [sourceUrls[0]],
  };
}

function resolveSourceUrls(
  raw: unknown,
  sourceUrls: string[]
): string[] {
  if (!Array.isArray(raw)) return [];

  const matched: string[] = [];
  for (const entry of raw) {
    if (typeof entry === "number" && sourceUrls[entry - 1]) {
      matched.push(sourceUrls[entry - 1]);
      continue;
    }
    if (typeof entry !== "string") continue;

    const trimmed = entry.trim();
    const indexMatch = trimmed.match(/^\[?(\d+)\]?$/);
    if (indexMatch) {
      const idx = Number(indexMatch[1]) - 1;
      if (sourceUrls[idx]) matched.push(sourceUrls[idx]);
      continue;
    }

    const found = sourceUrls.find(
      (u) => u === trimmed || u.includes(trimmed) || trimmed.includes(u)
    );
    if (found) matched.push(found);
  }

  return [...new Set(matched)];
}

function normalizeStatus(value: unknown): VerificationStatus | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replaceAll(" ", "_").replaceAll("-", "_");
  if (VALID_STATUSES.has(key as VerificationStatus)) {
    return key as VerificationStatus;
  }
  return STATUS_ALIASES[key.replaceAll("_", "")] ?? STATUS_ALIASES[key] ?? null;
}

function extractJsonObject(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced?.[1]) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  const aStart = text.indexOf("[");
  const aEnd = text.lastIndexOf("]");
  if (aStart >= 0 && aEnd > aStart) return text.slice(aStart, aEnd + 1);
  return text.trim();
}
