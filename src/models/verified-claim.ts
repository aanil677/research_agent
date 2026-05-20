/**
 * Class 2 — One claim evaluated by the fact-checker agent.
 *
 * The scraper produces ResearchSource items (raw evidence).
 * The fact-checker reads those sources, extracts claims, and returns
 * VerifiedClaim instances saying how well each claim is supported.
 * The writer agent uses these (plus sources) to build the final report.
 */

export type VerificationStatus =
  | "supported"
  | "partially_supported"
  | "unsupported"
  | "conflicting"
  | "unverifiable";

export interface VerifiedClaimData {
  /** The factual statement being evaluated. */
  claim: string;
  status: VerificationStatus;
  /** Why the fact-checker assigned this status. */
  explanation: string;
  /** URLs of ResearchSource entries that support or contradict this claim. */
  supportingSourceUrls: string[];
}

export class VerifiedClaim {
  readonly claim: string;
  readonly status: VerificationStatus;
  readonly explanation: string;
  readonly supportingSourceUrls: readonly string[];

  constructor(data: VerifiedClaimData) {
    this.claim = data.claim;
    this.status = data.status;
    this.explanation = data.explanation;
    this.supportingSourceUrls = [...data.supportingSourceUrls];
  }

  /** Human-readable status for reports and UI. */
  statusLabel(): string {
    const labels: Record<VerificationStatus, string> = {
      supported: "Supported",
      partially_supported: "Partially supported",
      unsupported: "Unsupported",
      conflicting: "Conflicting sources",
      unverifiable: "Could not verify",
    };
    return labels[this.status];
  }

  toJSON(): VerifiedClaimData {
    return {
      claim: this.claim,
      status: this.status,
      explanation: this.explanation,
      supportingSourceUrls: [...this.supportingSourceUrls],
    };
  }

  static fromJSON(data: VerifiedClaimData): VerifiedClaim {
    return new VerifiedClaim(data);
  }
}
