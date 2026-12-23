// What a run costs, in thousandths of a cent, and the ceiling that stops it. List prices per million tokens, read
// 2026-12-23: platform.claude.com/docs/en/about-claude/pricing and developers.openai.com/api/docs/models.
import { NO_USAGE, type Usage } from "./types.ts";

export const CLAUDE_MODEL = "claude-opus-5-6";
export const OPENAI_MODEL = "gpt-6.3-astra";

/** US cents per million tokens. OpenAI's cached input is counted at the full price, so its figure is a ceiling. */
const PRICES: Record<string, { input: number; cachedInput: number; cacheWrite: number; output: number }> = {
  [CLAUDE_MODEL]: { input: 400, cachedInput: 20, cacheWrite: 500, output: 2_000 },
  [OPENAI_MODEL]: { input: 800, cachedInput: 800, cacheWrite: 800, output: 4_000 },
};

export class Spend {
  private milliCents = 0;
  private readonly byModel = new Map<string, Usage>();
  readonly limitUsd: number;
  constructor(limitUsd: number) { this.limitUsd = limitUsd; }

  readonly add = (model: string, u: Usage): void => {
    const p = PRICES[model];
    if (!p) throw new Error(`no price for ${model}`);
    this.milliCents += (u.input * p.input + u.cachedInput * p.cachedInput + u.cacheWrite * p.cacheWrite + u.output * p.output) / 1_000;
    const b = this.byModel.get(model) ?? NO_USAGE;
    this.byModel.set(model, { input: b.input + u.input, cachedInput: b.cachedInput + u.cachedInput, cacheWrite: b.cacheWrite + u.cacheWrite, output: b.output + u.output });
  };

  get usd(): number { return this.milliCents / 100_000; }
  get reached(): boolean { return this.usd >= this.limitUsd; }
  get usage(): Record<string, Usage> { return Object.fromEntries(this.byModel); }
}
