/**
 * Class 7 — Writer agent.
 */

import type { ResearchLLM } from "../llm/research-llm.js";
import {
  ResearchReport,
  type ReportSection,
  type ResearchReportData,
} from "../models/research-report.js";
import { ResearchSource } from "../models/research-source.js";
import { VerifiedClaim } from "../models/verified-claim.js";
import { isWikipediaUrl } from "../utils/report-display.js";

const WRITER_SYSTEM_PROMPT = `Write a research summary. Use confident, direct language.
Never mention Wikipedia or Wikimedia. No URLs in the text.

Reply with ONLY this JSON shape:
{"title":"short title","summary":"two paragraphs","sections":[{"heading":"Key findings","body":"text"},{"heading":"Takeaways","body":"text"}]}`;

export class WriterAgent {
  private readonly llm: ResearchLLM;

  constructor(llm: ResearchLLM) {
    this.llm = llm;
  }

  async write(
    topic: string,
    sources: ResearchSource[],
    claims: VerifiedClaim[]
  ): Promise<ResearchReport> {
    const sourceData = sources.map((s) => s.toJSON());
    const claimData = claims.map((c) => c.toJSON());

    const raw = await this.llm.complete(
      WRITER_SYSTEM_PROMPT,
      formatWriterPrompt(topic, sources, claims)
    );

    const draft = parseReportJson(raw, topic, sources, claims);
    return new ResearchReport({
      topic,
      title: draft.title,
      summary: draft.summary,
      sections: draft.sections,
      sources: sourceData,
      verifiedClaims: claimData,
    });
  }
}

function formatSourceForWriter(source: ResearchSource, index: number): string {
  if (isWikipediaUrl(source.url)) {
    return `Background [${index}]:\n${source.title}: ${source.snippet}`;
  }
  return `Source [${index}]:\n${source.title}: ${source.snippet}`;
}

function formatWriterPrompt(
  topic: string,
  sources: ResearchSource[],
  claims: VerifiedClaim[]
): string {
  const sourceBlocks = sources
    .map((s, i) => formatSourceForWriter(s, i + 1))
    .join("\n");

  const claimLines =
    claims.length === 0
      ? ""
      : claims.map((c) => `- ${c.claim}`).join("\n");

  return `Topic: ${topic}

Material:
${sourceBlocks}

Points to cover:
${claimLines || "- Summarize the topic from the material above."}`;
}

interface RawReport {
  title?: string;
  summary?: string;
  sections?: unknown;
  report?: RawReport;
}

function parseReportJson(
  text: string,
  topic: string,
  sources: ResearchSource[],
  claims: VerifiedClaim[]
): Pick<ResearchReportData, "title" | "summary" | "sections"> {
  const candidates = [text, extractJsonBlob(text)];

  for (const candidate of candidates) {
    const parsed = tryParseJson(candidate, topic);
    if (parsed) return parsed;
  }

  const prose = proseFallback(text, topic);
  if (prose) return prose;

  return synthesizeFromInputs(topic, sources, claims);
}

function tryParseJson(
  jsonText: string,
  topic: string
): Pick<ResearchReportData, "title" | "summary" | "sections"> | null {
  try {
    let data = JSON.parse(jsonText) as RawReport;
    if (data.report && typeof data.report === "object") {
      data = data.report;
    }

    const title =
      pickString(data.title) ?? `Research overview: ${topic}`;
    const summary = pickString(data.summary) ?? "";
    const sections = normalizeSections(data.sections);

    if (summary && sections.length === 0) {
      return {
        title,
        summary,
        sections: [{ heading: "Overview", body: summary }],
      };
    }

    if (!summary && sections.length > 0) {
      return {
        title,
        summary: sections[0].body,
        sections: sections.slice(1).length
          ? sections.slice(1)
          : [{ heading: "Summary", body: sections[0].body }],
      };
    }

    if (summary && sections.length > 0) {
      return { title, summary, sections };
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeSections(sections: unknown): ReportSection[] {
  if (!Array.isArray(sections)) return [];
  const result: ReportSection[] = [];

  for (const item of sections) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const heading = pickString(row.heading ?? row.title ?? row.name);
    const body = pickString(row.body ?? row.content ?? row.text);
    if (heading && body) {
      result.push({ heading, body });
    }
  }
  return result;
}

function proseFallback(
  text: string,
  topic: string
): Pick<ResearchReportData, "title" | "summary" | "sections"> | null {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/^\s*\{[\s\S]*\}\s*$/m, "")
    .trim();

  if (cleaned.length < 80) return null;

  const paragraphs = cleaned.split(/\n\n+/).filter((p) => p.trim().length > 40);
  if (paragraphs.length === 0) return null;

  return {
    title: `Research overview: ${topic}`,
    summary: paragraphs[0].trim(),
    sections: paragraphs.slice(1, 4).map((p, i) => ({
      heading: i === 0 ? "Key findings" : "Additional notes",
      body: p.trim(),
    })),
  };
}

function synthesizeFromInputs(
  topic: string,
  sources: ResearchSource[],
  claims: VerifiedClaim[]
): Pick<ResearchReportData, "title" | "summary" | "sections"> {
  const summaryParts: string[] = [
    `This overview addresses ${topic}.`,
  ];

  if (sources.length > 0) {
    summaryParts.push(
      `Review of available material highlights ${sources[0].title}: ${stripHtml(sources[0].snippet).slice(0, 280)}`
    );
  }

  if (claims.length > 0) {
    summaryParts.push(claims[0].claim);
  }

  const sections: ReportSection[] = claims.slice(0, 4).map((c) => ({
    heading: "Research point",
    body: `${c.claim} ${c.explanation}`,
  }));

  if (sections.length === 0 && sources.length > 1) {
    sections.push({
      heading: "Context",
      body: stripHtml(sources[1].snippet).slice(0, 500),
    });
  }

  return {
    title: `Research overview: ${topic}`,
    summary: summaryParts.join(" "),
    sections,
  };
}

function pickString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

function extractJsonBlob(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  return text.trim();
}
