/**
 * Class 8 — Research workflow orchestrator.
 *
 * Runs the full pipeline in order:
 * load WebLLM → scrape → fact-check → write report.
 */

import {
  FactCheckerAgent,
  type FactCheckerAgentOptions,
  ScraperAgent,
  type ScraperAgentOptions,
  WriterAgent,
} from "../agents/index.js";
import { ResearchLLM, type ResearchLLMOptions } from "../llm/research-llm.js";
import { ResearchReport } from "../models/research-report.js";
import type { ResearchSource } from "../models/research-source.js";
import type { VerifiedClaim } from "../models/verified-claim.js";
import type { InitProgressCallback } from "@mlc-ai/web-llm";

export type WorkflowStage =
  | "loading_model"
  | "scraping"
  | "fact_checking"
  | "writing"
  | "done"
  | "error";

export interface WorkflowProgress {
  stage: WorkflowStage;
  message: string;
}

export interface ResearchWorkflowResult {
  topic: string;
  sources: ResearchSource[];
  claims: VerifiedClaim[];
  report: ResearchReport;
}

export interface ResearchWorkflowOptions {
  llm?: ResearchLLMOptions;
  scraper?: ScraperAgentOptions;
  factChecker?: FactCheckerAgentOptions;
}

export interface RunWorkflowOptions {
  /** WebLLM weight download / init progress. */
  onModelProgress?: InitProgressCallback;
  /** High-level step updates for the GUI. */
  onStage?: (progress: WorkflowProgress) => void;
}

export class ResearchWorkflow {
  private readonly llm: ResearchLLM;
  private readonly scraper: ScraperAgent;
  private readonly factChecker: FactCheckerAgent;
  private readonly writer: WriterAgent;

  constructor(options: ResearchWorkflowOptions = {}) {
    this.llm = new ResearchLLM(options.llm);
    this.scraper = new ScraperAgent(this.llm, options.scraper);
    this.factChecker = new FactCheckerAgent(this.llm, options.factChecker);
    this.writer = new WriterAgent(this.llm);
  }

  /** Shared LLM instance (e.g. to show model id in UI). */
  get researchLlm(): ResearchLLM {
    return this.llm;
  }

  /**
   * Run the full research pipeline for a user topic.
   */
  async run(
    topic: string,
    options: RunWorkflowOptions = {}
  ): Promise<ResearchWorkflowResult> {
    const trimmed = topic.trim();
    if (!trimmed) {
      throw new Error("ResearchWorkflow: topic cannot be empty");
    }

    const { onModelProgress, onStage } = options;

    try {
      if (!this.llm.isLoaded) {
        onStage?.({
          stage: "loading_model",
          message: "Preparing research engine…",
        });
        await this.llm.load(onModelProgress);
      }

      onStage?.({
        stage: "scraping",
        message: "Searching the web for sources…",
      });
      const sources = await this.scraper.scrape(trimmed);

      onStage?.({
        stage: "fact_checking",
        message: "Fact-checking claims against sources…",
      });
      const claims = await this.factChecker.factCheck(trimmed, sources);

      onStage?.({
        stage: "writing",
        message: "Writing research report…",
      });
      const report = await this.writer.write(trimmed, sources, claims);

      onStage?.({
        stage: "done",
        message: "Research complete.",
      });

      return { topic: trimmed, sources, claims, report };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown workflow error";
      onStage?.({ stage: "error", message });
      throw error;
    }
  }
}
