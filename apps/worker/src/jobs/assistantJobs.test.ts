// The assistant's part of the worker (09 §9): which model writes suggestions on which machine, and the 80% email's words.
import { describe, expect, it } from "vitest";
import { loadConfig } from "../config.ts";
import { assistantJob } from "./assistantJobs.ts";
import { renderNotification } from "./orderJobs.ts";

/** Away from a developer's machine the worker doesn't start without its database address (RT-021). */
const DB = { WORKER_DATABASE_URL: "postgres://worker@db.maple.test/maple" };

describe("the assistant's settings on the worker", () => {
  it("no key: nothing can be sent; the stand-in is allowed only on a machine that says it is local or ci", () => {
    for (const env of [{}, { MAPLE_ENV: "staging" }, { MAPLE_ENV: "production" }, { MAPLE_ENV: "local", NODE_ENV: "production" }]) {
      expect(loadConfig({ ...DB, ...env })).toMatchObject({ assistantApiKey: null, localStandIns: false });
    }
    for (const env of ["local", "ci"]) expect(loadConfig({ MAPLE_ENV: env })).toMatchObject({ assistantApiKey: null, localStandIns: true });
  });

  it("a key in a developer's shell under the usual name is not picked up", () => {
    expect(loadConfig({ MAPLE_ENV: "local", ANTHROPIC_API_KEY: "not-a-real-key-000000000000" }).assistantApiKey).toBeNull();
    expect(loadConfig({ ...DB, OPS_ASSISTANT_API_KEY: "test-key-not-real-000000" }).assistantApiKey).toBe("test-key-not-real-000000");
  });

  it("the monthly allowance has a default and refuses nonsense", () => {
    expect(loadConfig(DB).assistantMonthlyTokens).toBe(10_000_000);
    expect(loadConfig({ ...DB, OPS_ASSISTANT_MONTHLY_TOKENS: "250000" }).assistantMonthlyTokens).toBe(250_000);
    for (const bad of ["0", "-5", "lots", "1.5"]) expect(() => loadConfig({ ...DB, OPS_ASSISTANT_MONTHLY_TOKENS: bad }), bad).toThrow(/OPS_ASSISTANT_MONTHLY_TOKENS/);
  });

  it("the job runs every five minutes, well inside the worker's ten-minute stuck limit", () => {
    const job = assistantJob({ pool: {} as never, logger: {} as never, clock: { now: () => new Date() }, suggester: null, monthlyTokenBudget: 1000 });
    expect(job).toMatchObject({ name: "assistant.suggest", everyMs: 300_000 });
  });
});

describe("the 80% email (09 §9)", () => {
  it("renders in every language with the month and the share, and no unfilled placeholder", () => {
    for (const locale of ["en-CA", "zh-Hans", "zh-Hant", "fr-CA"] as const) {
      const m = renderNotification("MERCHANT", "admin.assistant_budget", locale, "EMAIL", { key: "2027-01", scope: "83" });
      expect(m?.subject, locale).toContain("83");
      expect(m?.body, locale).toContain("2027-01");
      expect(m?.body, locale).toContain("OPS_ASSISTANT_MONTHLY_TOKENS");
      expect(`${m?.subject} ${m?.body}`, locale).not.toMatch(/\{[a-z_]+\}/);
      expect(renderNotification("MERCHANT", "admin.assistant_budget", locale, "SMS", { key: "2027-01", scope: "83" })).toBeNull();
    }
  });

  it("other alerts still find their words where they were", () => {
    expect(renderNotification("MERCHANT", "admin.switch_off", "en-CA", "EMAIL", { key: "orders.new", scope: "GLOBAL" })?.body).toContain("orders.new");
    expect(renderNotification("MERCHANT", "admin.assistant_nothing", "en-CA", "EMAIL", { key: "a", scope: "b" })).toBeNull();
  });
});
