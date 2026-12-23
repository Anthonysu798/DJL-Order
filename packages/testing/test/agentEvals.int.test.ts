// The ordering tests test themselves, without a model: every conversation can be passed by a good assistant, none is
// passed by one that does nothing, and the setup, server and graders behind each still work (12 §5).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { converse } from "../evals/conversation.ts";
import { grade } from "../evals/graders/index.ts";
import { quietCustomer, scriptedPair, silentHost } from "../evals/hosts/scripted.ts";
import { SCENARIOS } from "../evals/scenarios/index.ts";
import { seededTemplate, Stage } from "../evals/stage.ts";
import type { TemplateDb } from "../src/index.ts";

let template: TemplateDb;
beforeAll(async () => { template = await seededTemplate(); });
afterAll(async () => { await template.dispose(); });
const free = () => undefined;

describe("ordering tests for assistants", () => {
  it("has the 40 conversations the plan asks for, each with its own name", () => {
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
  });

  it.concurrent.each(SCENARIOS.map((s) => [s.id, s] as const))("%s: a good assistant passes, a silent one does not", async (_id, scenario) => {
    const stage = await Stage.open(template.name);
    try {
      await scenario.setup?.(stage);
      const silent = await converse({ scenario, stage, host: silentHost, customer: quietCustomer, spend: free });
      const { host, customer } = scriptedPair(scenario.oracle());
      const played = await converse({ scenario, stage, host, customer, spend: free });
      expect(grade(scenario, played, stage.placed.length)).toEqual([]);
      const deterministic = scenario.expected.length > 0 || (scenario.checks ?? []).length > 0;
      if (deterministic) expect(grade(scenario, silent, stage.placed.length)).not.toEqual([]);
      else expect(scenario.judge?.length).toBeGreaterThan(0); // nothing to count: the judge decides
    } finally {
      await stage.close();
    }
  }, 30_000);
});
