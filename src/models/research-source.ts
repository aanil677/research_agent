/**
 * Class 1 — One piece of evidence gathered from the web.
 * Created by the scraper agent; referenced by VerifiedClaim and the writer.
 */
export interface ResearchSourceData {
  url: string;
  title: string;
  snippet: string;
  content?: string;
  retrievedAt?: string; // ISO 8601
}

export class ResearchSource {
  readonly url: string;
  readonly title: string;
  readonly snippet: string;
  readonly content?: string;
  readonly retrievedAt: Date;

  constructor(data: ResearchSourceData) {
    this.url = data.url;
    this.title = data.title;
    this.snippet = data.snippet;
    this.content = data.content;
    this.retrievedAt = data.retrievedAt
      ? new Date(data.retrievedAt)
      : new Date();
  }

  citationLabel(): string {
    return `[${this.title}](${this.url})`;
  }

  toJSON(): ResearchSourceData {
    return {
      url: this.url,
      title: this.title,
      snippet: this.snippet,
      content: this.content,
      retrievedAt: this.retrievedAt.toISOString(),
    };
  }

  static fromJSON(data: ResearchSourceData): ResearchSource {
    return new ResearchSource(data);
  }
}
