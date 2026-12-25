import { describe, expect, it } from "vitest";
import type { Job } from "../schedule.ts";
import { countedJobs } from "./fleetJobs.ts";

describe("job runs counted for the console's list of running instances (09 §11a)", () => {
  it("counts a run that finished and a run that threw, and still hands the error to the scheduler", async () => {
    const seen: boolean[] = [];
    const jobs: Job[] = [
      { name: "fine", everyMs: 1_000, run: async () => undefined },
      { name: "broken", everyMs: 5_000, run: async () => { throw new Error("database is away"); } },
    ];
    const [fine, broken] = countedJobs(jobs, { record: (failed, ms) => { expect(ms).toBeGreaterThanOrEqual(0); seen.push(failed); } });
    expect([fine?.name, fine?.everyMs, broken?.name, broken?.everyMs]).toEqual(["fine", 1_000, "broken", 5_000]);
    await fine?.run();
    await expect(broken?.run()).rejects.toThrow("database is away");
    expect(seen).toEqual([false, true]);
  });
});
