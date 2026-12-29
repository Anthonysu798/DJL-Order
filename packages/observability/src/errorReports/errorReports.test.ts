import { describe, expect, it, vi } from "vitest";
import { createLogger } from "../logger/index.ts";
import { parseDsn, reportingSink } from "./index.ts";

const DSN = "https://0123456789abcdef0123456789abcdef@errors.example.test/42";
function setup() {
  const sent: { url: string; init: RequestInit }[] = [];
  let time = 1_000_000;
  const lines: string[] = [];
  const fetch = vi.fn(async (url: unknown, init: unknown) => { sent.push({ url: String(url), init: init as RequestInit }); return new Response(null, { status: 200 }); });
  const logger = createLogger({ service: "worker", sink: reportingSink((l) => lines.push(l), { dsn: DSN, environment: "staging", release: "abc1234", fetch: fetch as never, now: () => time }) });
  const event = (i: number) => JSON.parse(String(sent[i]?.init.body).split("\n")[2] ?? "{}") as Record<string, unknown>;
  return { logger, sent, lines, event, later: (ms: number) => { time += ms; }, fetch };
}

describe("error reports", () => {
  it("sends errors only, once a minute for the same message, and keeps the log complete", () => {
    const s = setup();
    s.logger.info("fine"); s.logger.warn("hm");
    s.logger.error("job.failed", { job: "outbox" }); s.logger.error("job.failed", { job: "outbox" });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]?.url).toBe("https://errors.example.test/api/42/envelope/");
    expect(s.event(0)).toMatchObject({ level: "error", release: "abc1234", environment: "staging", message: { formatted: "job.failed" }, extra: { job: "outbox" } });
    s.later(61_000);
    s.logger.error("job.failed");
    expect(s.sent).toHaveLength(2);
    expect(s.lines).toHaveLength(5);
  });

  it("a storm of different errors stays at 30 requests a minute", () => {
    const s = setup();
    for (let i = 0; i < 100; i++) s.logger.error(`broken ${i}`);
    expect(s.sent).toHaveLength(30);
  });

  it("RT-210: what the log hides, the service never sees", () => {
    const s = setup();
    s.logger.error("notify.failed", { email: "wei@example.test", phone: "+14165550199", err: new Error("mail to wei@example.test refused") });
    expect(String(s.sent[0]?.init.body)).not.toMatch(/wei@example|4165550199/);
  });

  it("a service that is down changes nothing", async () => {
    const s = setup();
    s.fetch.mockRejectedValueOnce(new Error("down"));
    expect(() => s.logger.error("x")).not.toThrow();
    await Promise.resolve();
  });

  it("a wrong address stops the start; none means none", () => {
    for (const bad of ["http://0123456789abcdef@h/1", "https://h/1", "nonsense", "https://0123456789abcdef@h/project"]) expect(() => parseDsn(bad), bad).toThrow(/SENTRY_DSN/);
    const usual = () => undefined;
    expect(reportingSink(usual, { dsn: "", environment: "ci", release: "0" })).toBe(usual);
  });
});
