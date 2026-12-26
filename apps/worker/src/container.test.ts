// What the running worker really does: the job list of the container itself, not of the parts (09 §9, §11a, §17). A job
// dropped from it would leave every other test green. Nothing is started and no database is asked.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createContainer } from "./container.ts";

describe("the worker's container", () => {
  it("runs the console's own jobs, each under one name", async () => {
    const worker = createContainer({ MAPLE_ENV: "local", WORKER_LOG_LEVEL: "error" });
    const names = worker.jobs.map((j) => j.name);
    await worker.close();
    expect(names).toEqual(expect.arrayContaining(["outbox.dispatch", "assistant.suggest", "fleet.sweep", "notices.sweep", "idempotency.sweep"]));
    expect(new Set(names).size).toBe(names.length);
  });

  it("api, mcp and worker each start their own health samples, and only in main.ts", () => {
    for (const app of ["api", "mcp", "worker"]) expect(readFileSync(join(import.meta.dirname, `../../${app}/src/main.ts`), "utf8"), app).toMatch(/fleet\.start\(\)/);
  });
});
