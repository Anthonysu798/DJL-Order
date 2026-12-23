import { memoryLogger } from "@maple/observability";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createScheduler, type Job } from "./schedule.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("scheduler", () => {
  it("runs each job on its interval and never overlaps a slow run", async () => {
    let active = 0;
    let maxActive = 0;
    let runs = 0;
    const slow: Job = { name: "slow", everyMs: 100, run: async () => {
      active++; maxActive = Math.max(maxActive, active); runs++;
      await new Promise((r) => setTimeout(r, 250));
      active--;
    } };
    const s = createScheduler([slow], memoryLogger(), globalThis);
    s.start();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(maxActive).toBe(1);
    expect(runs).toBe(3); // 0 → 250 run, +100 wait, 350 → 600, +100, 700 → 950
    await s.stop();
  });

  it("logs a failing job (redacted) and keeps scheduling it", async () => {
    const log = memoryLogger();
    let runs = 0;
    const s = createScheduler([{ name: "flaky", everyMs: 50, run: async () => { runs++; throw new Error("boom for 4165550123"); } }], log, globalThis);
    s.start();
    await vi.advanceTimersByTimeAsync(120);
    expect(runs).toBe(3);
    expect(log.lines.filter((l) => l.msg === "job.failed")).toHaveLength(3);
    expect(JSON.stringify(log.lines)).not.toContain("4165550123");
    await s.stop();
  });

  it("stop() waits for in-flight runs and schedules nothing after", async () => {
    let finished = false;
    let runs = 0;
    const s = createScheduler([{ name: "j", everyMs: 10, run: async () => { runs++; await new Promise((r) => setTimeout(r, 30)); finished = true; } }], memoryLogger(), globalThis);
    s.start();
    await vi.advanceTimersByTimeAsync(1);
    const stopping = s.stop();
    await vi.advanceTimersByTimeAsync(30);
    await stopping;
    expect(finished).toBe(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(runs).toBe(1);
  });
});
