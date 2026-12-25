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
  answer(request: AssistantRequest): Promise<AssistantReply>;
}

export type AssistantErrorKind = "BUSY" | "UNAVAILABLE" | "REJECTED";
export class AssistantError extends Error {
  readonly kind: AssistantErrorKind;
  readonly status: number | null;
  constructor(kind: AssistantErrorKind, status: number | null) {
    super(`assistant ${kind}`);
    this.name = "AssistantError";
    this.kind = kind;
    this.status = status;
  }
}
