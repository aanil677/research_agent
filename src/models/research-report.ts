import type { ResearchSourceData } from "./research-source.js";
import type { VerifiedClaimData } from "./verified-claim.js";

/**
 * Class 3 — Final output from the writer agent.
 *
 * The writer takes the user's topic, ResearchSource list, and
 * VerifiedClaim list, then produces a structured report the GUI
 * can render (or export as markdown).
 */

export interface ReportSection {
  heading: string;
  body: string;
}

export interface ResearchReportData {
  /** Original user input. */
  topic: string;
  title: string;
  /** Short overview (1–3 paragraphs). */
  summary: string;
  sections: ReportSection[];
  /** All sources cited in this research run. */
  sources: ResearchSourceData[];
  /** Fact-check results referenced in the report. */
  verifiedClaims: VerifiedClaimData[];
  generatedAt?: string;
}

export class ResearchReport {
  readonly topic: string;
  readonly title: string;
  readonly summary: string;
  readonly sections: readonly ReportSection[];
  readonly sources: readonly ResearchSourceData[];
  readonly verifiedClaims: readonly VerifiedClaimData[];
  readonly generatedAt: Date;

  constructor(data: ResearchReportData) {
    this.topic = data.topic;
    this.title = data.title;
    this.summary = data.summary;
    this.sections = data.sections.map((s) => ({ ...s }));
    this.sources = data.sources.map((s) => ({ ...s }));
    this.verifiedClaims = data.verifiedClaims.map((c) => ({ ...c }));
    this.generatedAt = data.generatedAt
      ? new Date(data.generatedAt)
      : new Date();
  }

  /** Full report as markdown for display or download. */
  toMarkdown(): string {
    const lines: string[] = [
      `# ${this.title}`,
      "",
      `**Topic:** ${this.topic}`,
      "",
      "## Summary",
      "",
      this.summary,
      "",
    ];

    for (const section of this.sections) {
      lines.push(`## ${section.heading}`, "", section.body, "");
    }

    if (this.verifiedClaims.length > 0) {
      lines.push("## Fact-check summary", "");
      for (const claim of this.verifiedClaims) {
        const status = claim.status.replaceAll("_", " ");
        lines.push(`- **${status}:** ${claim.claim}`);
        lines.push(`  - ${claim.explanation}`);
      }
      lines.push("");
    }

    if (this.sources.length > 0) {
      lines.push("## Sources", "");
      for (const source of this.sources) {
        lines.push(`- [${source.title}](${source.url})`);
      }
      lines.push("");
    }

    return lines.join("\n").trim();
  }

  toJSON(): ResearchReportData {
    return {
      topic: this.topic,
      title: this.title,
      summary: this.summary,
      sections: this.sections.map((s) => ({ ...s })),
      sources: this.sources.map((s) => ({ ...s })),
      verifiedClaims: this.verifiedClaims.map((c) => ({ ...c })),
      generatedAt: this.generatedAt.toISOString(),
    };
  }

  static fromJSON(data: ResearchReportData): ResearchReport {
    return new ResearchReport(data);
  }
}
