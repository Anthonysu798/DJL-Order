import type { FleetInstance, FleetSample, SystemHealth } from "@maple/contracts";
import { I18nProvider, LOCALES, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Fleet } from "./Fleet.tsx";

const A = "0190a1b2-0000-7000-8000-00000000000a";
const sample = (minute: number, over: Partial<FleetSample> = {}): FleetSample => ({ at: `2026-12-24T12:${String(minute).padStart(2, "0")}:00.000Z`, interval_s: 60, cpu_pct: 4, rss_bytes: 180 * 1024 ** 2, requests: 30, errors: 0, slow: 0, ...over });
const instance = (over: Partial<FleetInstance> = {}): FleetInstance => ({
  instance_id: A, service: "api", version: "abc1234", started_at: "2026-12-24T09:00:00.000Z", last_sample_at: "2026-12-24T12:03:00.000Z", age_s: 20, status: "FRESH",
  cpu: { process_pct: 4, load_1m: 1, cores: 4 }, memory: { rss_bytes: 180 * 1024 ** 2, heap_used_bytes: 50, heap_limit_bytes: 200, machine_total_bytes: 1000, machine_free_bytes: 500 },
  event_loop: { p99_ms: 21 }, disk: null, history: [sample(1, { requests: 10 }), sample(2, { requests: 20, cpu_pct: 7.5 }), sample(3, { requests: 42, cpu_pct: 12.5 })], ...over,
});
const health = (instances: FleetInstance[], answeredBy: string | null = A) =>
  ({ instance_id: answeredBy, fleet: { as_of: "2026-12-24T12:03:20.000Z", stale_after_s: 150, instances } }) as unknown as SystemHealth; // the panel reads these two fields only

const html = (h: SystemHealth, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}><Fleet health={h} /></I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("running instances panel (09 §11a)", () => {
  it("lists an instance with its status, id, commit, uptime and the latest of each history", () => {
    const page = text(html(health([instance()])));
    for (const words of ["Running instances", "API", "1 reporting", "Reporting", "0190a1b2", "Commit abc1234", "Up for 3 hrs 3 mins", "Answered this page", "Requests a minute", "42", "Processor", "12.5%", "Memory", "180 MB", "Every reporting instance runs commit abc1234."]) {
      expect(page, words).toContain(words);
    }
    expect(page).not.toContain("server error");
  });

  it("each small chart says in words what it shows, for people who cannot see it", () => {
    const markup = html(health([instance()]));
    expect(markup).toContain('aria-label="Requests a minute, last hour: lowest 10, highest 42, latest 42"');
    expect(markup).toContain('aria-label="Processor, last hour: lowest 4%, highest 12.5%, latest 12.5%"');
    expect((markup.match(/<svg/g) ?? []).length).toBe(3);
  });

  it("a service with nothing reporting says so, and one that went silent says for how long", () => {
    const page = text(html(health([instance({ status: "STALE", age_s: 600 })], null)));
    for (const words of ["0 reporting", "None of these is reporting now", "Silent for 10 mins", "MCP server", "Worker", "Nothing has reported in the last hour"]) expect(page, words).toContain(words);
    expect(page).not.toContain("Answered this page");
    expect(page).not.toContain("Every reporting instance");
  });

  it("two commits at once are named, with how many instances run each", () => {
    const fleet = [instance(), instance({ instance_id: "0190a1b2-0000-7000-8000-00000000000b", version: "def5678" }), instance({ instance_id: "0190a1b2-0000-7000-8000-00000000000c", service: "worker", version: "def5678" })];
    const page = text(html(health(fleet)));
    expect(page).toContain("2 commits are running at once. A deploy may be half finished: def5678 on 2 instances, abc1234 on 1 instance.");
    expect(page).toContain("Job runs a minute");
  });

  it("failures in the hour are said in words: server errors for the api, failed runs for the worker", () => {
    const failing = [sample(1, { errors: 2 }), sample(2, { errors: 1 })];
    expect(text(html(health([instance({ history: failing })])))).toContain("3 server errors in the last hour");
    expect(text(html(health([instance({ service: "worker", history: failing })])))).toContain("3 job runs failed in the last hour");
  });

  it("an instance with one sample so far shows its numbers and no chart yet", () => {
    const markup = html(health([instance({ history: [sample(3)] })]));
    expect(markup).not.toContain("<svg");
    expect(text(markup)).toContain("180 MB");
  });

  it.each(LOCALES)("renders in %s with every sentence translated", (locale) => {
    const page = text(html(health([instance(), instance({ instance_id: "0190a1b2-0000-7000-8000-00000000000b", version: "def5678", status: "STALE", age_s: 900, history: [sample(1, { errors: 1 })] })]), locale));
    expect(page).not.toMatch(/systemFleet\.|\{[a-z]+\}/); // no missing key, no unfilled variable
    expect(page).toContain("abc1234");
  });
});
