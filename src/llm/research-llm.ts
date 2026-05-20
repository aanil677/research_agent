/**
 * Class 4 — Thin wrapper around LangChain's ChatWebLLM.
 *
 * All three agents (scraper, fact-checker, writer) share one ResearchLLM
 * instance so the model is downloaded and loaded only once per session.
 */

import { ChatWebLLM } from "@langchain/community/chat_models/webllm";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import type { InitProgressCallback } from "@mlc-ai/web-llm";

/** Default model — small enough for browser use; change if you need higher quality. */
export const DEFAULT_RESEARCH_MODEL =
  "Phi-3-mini-4k-instruct-q4f16_1-MLC";

export interface ResearchLLMOptions {
  model?: string;
  temperature?: number;
}

export class ResearchLLM {
  private readonly chatModel: ChatWebLLM;
  private loaded = false;

  constructor(options: ResearchLLMOptions = {}) {
    const model = options.model ?? DEFAULT_RESEARCH_MODEL;
    this.chatModel = new ChatWebLLM({
      model,
      chatOptions: {
        temperature: options.temperature ?? 0.4,
      },
    });
  }

  /** Model id passed to WebLLM (e.g. for status UI). */
  get modelId(): string {
    return this.chatModel.model;
  }

  /** True after load() finishes — required before complete(). */
  get isLoaded(): boolean {
    return this.loaded;
  }

  /**
   * Download and initialize WebLLM weights (first run can take minutes).
   * Pass onProgress to update a progress bar in the GUI.
   */
  async load(onProgress?: InitProgressCallback): Promise<void> {
    await this.chatModel.initialize(onProgress);
    this.loaded = true;
  }

  /**
   * Run one LLM turn: system instructions + user content → text reply.
   * Used by every agent with a different system prompt.
   */
  async complete(systemPrompt: string, userPrompt: string): Promise<string> {
    if (!this.loaded) {
      throw new Error("ResearchLLM: call load() before complete()");
    }

    const response = await this.chatModel.invoke([
      new SystemMessage(systemPrompt),
      new HumanMessage(userPrompt),
    ]);

    const { content } = response;
    return typeof content === "string" ? content : String(content);
  }
}
