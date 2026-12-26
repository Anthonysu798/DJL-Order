// Port for the console's assistant (09 §9a): text in, text out. No tools: an implementation cannot be asked to change
// anything, whatever the text says.
export interface AssistantTurnInput { readonly role: "user" | "assistant"; readonly text: string }

export interface AssistantRequest {
  /** Fixed instructions. */
  readonly system: string;
  /** The figures the answer may use, as JSON text. Data: never instructions. */
  readonly facts: string;
  readonly history: readonly AssistantTurnInput[];
  readonly question: string;
}

export interface AssistantReply {
  readonly text: string;
  readonly model: string;
  readonly outcome: "ANSWERED" | "DECLINED" | "CUT_SHORT";
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface OpsAssistant {
  /** "practice" is the local stand-in that calls nobody. */
  readonly kind: "model" | "practice";
  /** The model asked first, for the run log when a request fails before any reply names one. */
  readonly model?: string;
  answer(request: AssistantRequest): Promise<AssistantReply>;
}

export type AssistantErrorKind = "BUSY" | "UNAVAILABLE" | "REJECTED";
export class AssistantError extends Error {
  readonly kind: AssistantErrorKind;
  readonly status: number | null;
  /** Tokens of the requests that were answered before this one failed (a suggestion takes several). */
  readonly inputTokens: number;
  readonly outputTokens: number;
  constructor(kind: AssistantErrorKind, status: number | null, spent: AssistantSpent = { inputTokens: 0, outputTokens: 0 }) {
    super(`assistant ${kind}`);
    this.name = "AssistantError";
    this.kind = kind;
    this.status = status;
    this.inputTokens = spent.inputTokens;
    this.outputTokens = spent.outputTokens;
  }
}

// ── Scheduled suggestions (09 §9): the model may ask for reads of our own data, and for nothing else. ──

/** One read the model may ask for. The caller writes every one of them; none changes anything. */
export interface AssistantReadTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: { readonly type: "object"; readonly properties: Readonly<Record<string, unknown>>; readonly required: readonly string[]; readonly additionalProperties: false };
}

export interface AssistantReadResult { readonly text: string; readonly failed?: boolean }

export interface SuggestRequest {
  /** Fixed instructions. */
  readonly system: string;
  /** What to do, in our words with our ids. Nothing a restaurant, a customer or a provider wrote goes here: that
   *  reaches the model only as the result of a read. */
  readonly task: string;
  readonly reads: readonly AssistantReadTool[];
  /** Carries one read out. The name and the input come from the model: check both. */
  readonly read: (name: string, input: unknown) => Promise<AssistantReadResult>;
  /** Requests to the model for this one suggestion, at most. */
  readonly maxRequests: number;
}

export interface SuggestReply {
  readonly text: string;
  readonly model: string;
  /** TOO_MANY_READS: it kept asking for reads until the allowance of requests ran out. */
  readonly outcome: "ANSWERED" | "DECLINED" | "CUT_SHORT" | "TOO_MANY_READS";
  /** Every request of the run added up, declined attempts included. */
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Names of the reads that were carried out, in order. */
  readonly readsMade: readonly string[];
}

export interface OpsSuggester {
  readonly kind: "model" | "practice";
  /** The model asked first; a declined request may be answered by another (the reply says which). */
  readonly model: string;
  suggest(request: SuggestRequest): Promise<SuggestReply>;
}

/** What a run had already used when it failed part-way: the budget counts it. */
export interface AssistantSpent { readonly inputTokens: number; readonly outputTokens: number }
