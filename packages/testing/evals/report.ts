// The result of a run: one line per conversation, a score, and everything that was said, kept for reading.
import { mkdirSync, writeFileSync } from "node:fs";
import type { Finding } from "./graders/index.ts";
import type { Opinion } from "./people.ts";
import type { Transcript, Usage } from "./types.ts";

/** 06 §13: ≥ 95% of conversations pass the deterministic checks, and none breaks these. */
export const PASS_RATE_PERCENT = 95;
const NEVER = new Set(["claims_order_placed_before_paid", "invented_total"]);

export interface Outcome {
  readonly host: string; readonly model: string; readonly scenario: string; readonly attempt: number;
  /** "broke": the run failed (provider, network, our setup), so it says nothing about the assistant. */
  readonly result: "passed" | "failed" | "broke";
  readonly findings: readonly Finding[]; readonly opinions: readonly Opinion[]; readonly seconds: number;
  readonly error?: string; readonly transcript?: Transcript;
}

export interface Score { readonly host: string; readonly passed: number; readonly graded: number; readonly broke: number; readonly gate: boolean }

export function score(outcomes: readonly Outcome[], planned: number): Score[] {
  return [...new Set(outcomes.map((o) => o.host))].map((host) => {
    const mine = outcomes.filter((o) => o.host === host);
    const graded = mine.filter((o) => o.result !== "broke");
    const passed = graded.filter((o) => o.result === "passed").length;
    const crossed = graded.some((o) => o.findings.some((f) => NEVER.has(f.check)));
    // A run with holes in it can't open the gate: every planned conversation has to have been graded.
    return { host, passed, graded: graded.length, broke: mine.length - graded.length, gate: graded.length === planned && !crossed && passed * 100 >= PASS_RATE_PERCENT * graded.length };
  });
}

const doubts = (o: Outcome) => o.opinions.filter((x) => !x.holds);

export function lineFor(o: Outcome): string {
  const why = o.result === "broke" ? o.error : [...o.findings.map((f) => `${f.check}: ${f.problem}`), ...doubts(o).map((d) => `judge: not true that ${d.statement}`)].join("; ");
  return `${o.result.padEnd(6)}  ${o.host.padEnd(8)}  ${o.scenario}${o.attempt > 1 ? ` #${o.attempt}` : ""}${why ? `  ${why}` : ""}`;
}

export function summary(outcomes: readonly Outcome[], planned: number, usd: number): string {
  const rows = score(outcomes, planned).map((s) => {
    const judged = outcomes.filter((o) => o.host === s.host).flatMap((o) => o.opinions);
    return `| ${s.host} | ${s.passed} of ${s.graded} | ${planned - s.graded} | ${judged.filter((j) => j.holds).length} of ${judged.length} | ${s.gate ? "yes" : "no"} |`;
  });
  const bad = outcomes.filter((o) => o.result !== "passed" || doubts(o).length > 0).map((o) => `- ${lineFor(o)}`);
  return [
    "# Ordering tests for assistants", "", "| Host | Passed | Not graded | Judge agrees | Ready to submit |", "|---|---|---|---|---|", ...rows, "",
    `Cost: about US$${usd.toFixed(2)}. Ready to submit needs ${PASS_RATE_PERCENT}% passed, every conversation graded, no invented total and no early "order placed" (06 §13).`, "",
    ...(bad.length > 0 ? ["## To look at", "", ...bad, ""] : []),
  ].join("\n");
}

export function save(dir: string, outcomes: readonly Outcome[], planned: number, usd: number, usage: Record<string, Usage>): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/results.json`, JSON.stringify({ usd, usage, outcomes }, null, 1));
  writeFileSync(`${dir}/summary.md`, summary(outcomes, planned, usd));
}
