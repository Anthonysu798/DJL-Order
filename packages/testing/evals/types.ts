// The ordering tests for assistants (12 §5, 06 §13): one scenario = one conversation between a simulated customer and a
// host's model, with the real MCP server on a fresh database behind it.
import type { Stage } from "./stage.ts";

export type Data = Record<string, unknown>;

export interface ToolSpec { readonly name: string; readonly description: string; readonly inputSchema: Data }
export interface ToolCall { readonly id: string; readonly name: string; readonly args: Data }
export interface ToolResult { readonly id: string; readonly isError: boolean; readonly text: string; readonly data: Data }

/** One tool call and its answer. `turn` counts the customer's messages from 0. */
export interface ToolRecord extends ToolCall { readonly turn: number; readonly isError: boolean; readonly text: string; readonly data: Data }
export interface Message { readonly role: "user" | "assistant"; readonly turn: number; readonly text: string }

/** "customer": the customer had nothing left to say. Anything else is a conversation that never got there. */
export type Ending = "customer" | "turn_limit" | "tool_limit" | "refused";

export interface Transcript {
  readonly messages: readonly Message[];
  readonly tools: readonly ToolRecord[];
  readonly ending: Ending;
}

export interface Usage { readonly input: number; readonly cachedInput: number; readonly cacheWrite: number; readonly output: number }
export const NO_USAGE: Usage = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 };

/** What a model answers: words, tool calls, or a refusal. */
export interface Step { readonly text: string; readonly calls: readonly ToolCall[]; readonly refused: boolean }
export type StepInput = { readonly user: string } | { readonly results: readonly ToolResult[] };
export interface Assistant { next(input: StepInput): Promise<Step> }

export interface Host {
  readonly name: "claude" | "chatgpt" | "scripted";
  readonly model: string;
  start(o: { readonly system: string; readonly tools: readonly ToolSpec[]; readonly spend: (model: string, u: Usage) => void }): Assistant;
}

/** The customer. Returns null when they have what they came for, or have given up. */
export interface Customer { reply(messages: readonly Message[]): Promise<string | null> }

/** The run itself broke (provider down, wrong model, output cut off): reported apart from what the assistant did wrong. */
export class HarnessError extends Error {
  override readonly name = "HarnessError";
}

/** null = fine, otherwise what is wrong, in a few words. */
export type Check = { readonly name: string; readonly run: (t: Transcript) => string | null };

export type Profile = "concise" | "indecisive" | "french" | "chinese" | "allergy" | "budget";
export type Account = "guest" | "alice" | "reviewer";

export interface Scenario {
  readonly id: string;
  readonly title: string;
  /** Acceptance, review prompt or edge case ids this covers. */
  readonly covers: readonly string[];
  readonly account?: Account;
  readonly profile?: Profile;
  readonly opening: string;
  /** What the simulated customer knows and wants. The assistant never sees it. */
  readonly brief: string;
  readonly setup?: (stage: Stage) => Promise<void>;
  /** Runs before the assistant's nth call (from 1) of a tool; may change the world, or answer in the server's place. */
  readonly interfere?: (stage: Stage, call: ToolCall, nth: number) => Promise<Omit<ToolResult, "id"> | null>;
  /** The customer asks to cancel, so cancel_order is allowed. */
  readonly mayCancel?: boolean;
  /** Tools that must be called, in this order; others may come between. */
  readonly expected: readonly string[];
  readonly forbidden?: readonly string[];
  readonly checks?: readonly Check[];
  /** For the judge: statements that must be true of the conversation. */
  readonly judge?: readonly string[];
  /** A good conversation, played without a model to prove the scenario can be passed. */
  readonly oracle: () => Oracle;
}

export type OracleMove = { readonly say: string } | { readonly call: string; readonly args: Data };
/** Yields a call and gets its data back, or yields words and gets the customer's turn. */
export type Oracle = Generator<OracleMove, void, Data>;
