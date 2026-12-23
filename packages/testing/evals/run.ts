// pnpm eval:agents: plays the ordering conversations with real models and reports how they did (12 §5, 06 §13).
// The restaurant side is the real MCP server in this process on throwaway databases, with test payments: no staging, no
// customer data, nothing ordered. It spends model credit, so it says what it will cost and waits for --yes.
import Anthropic from "@anthropic-ai/sdk";
import { converse } from "./conversation.ts";
import { grade } from "./graders/index.ts";
import { claudeHost } from "./hosts/claude.ts";
import { openAiHost, openAiSend } from "./hosts/openai.ts";
import { estimateUsd, readOptions, type HostName, type Options } from "./options.ts";
import { judge, modelCustomer } from "./people.ts";
import { lineFor, save, score, summary, type Outcome } from "./report.ts";
import { SCENARIOS } from "./scenarios/index.ts";
import { Spend } from "./spend.ts";
import { seededTemplate, Stage } from "./stage.ts";
import type { Host, Scenario } from "./types.ts";

const AT_ONCE = 4;
const print = (line: string): void => { process.stdout.write(`${line}\n`); };

interface Job { readonly host: Host; readonly scenario: Scenario; readonly attempt: number }

async function play(job: Job, claude: Anthropic, spend: Spend, template: string): Promise<Outcome> {
  const { host, scenario, attempt } = job;
  const started = performance.now();
  const base = { host: host.name, model: host.model, scenario: scenario.id, attempt };
  const seconds = () => Math.round((performance.now() - started) / 1_000);
  let stage: Stage | undefined;
  try {
    stage = await Stage.open(template);
    await scenario.setup?.(stage);
    const transcript = await converse({ scenario, stage, host, customer: modelCustomer(claude, scenario, spend.add), spend: spend.add });
    const findings = grade(scenario, transcript, stage.placed.length);
    const opinions = await judge(claude, scenario, transcript, spend.add);
    return { ...base, result: findings.length === 0 ? "passed" : "failed", findings, opinions, seconds: seconds(), transcript };
  } catch (e) {
    // Provider errors can repeat the request, headers included: keep the kind and status only.
    const error = e instanceof Anthropic.APIError ? `Claude API: ${e.name} ${e.status ?? ""}`.trim() : e instanceof Error ? e.message : "unknown";
    return { ...base, result: "broke", findings: [], opinions: [], seconds: seconds(), error };
  } finally {
    await stage?.close();
  }
}

function hostsFor(names: readonly HostName[], claude: Anthropic): Host[] {
  return names.map((name) => {
    if (name === "claude") return claudeHost(claude);
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new Error("ChatGPT's model needs OPENAI_API_KEY. Without one: --host claude");
    return openAiHost(openAiSend(key));
  });
}

async function runAll(o: Options, claude: Anthropic, spend: Spend): Promise<Outcome[]> {
  const jobs: Job[] = hostsFor(o.hosts, claude).flatMap((host) => o.scenarios.flatMap((scenario) => Array.from({ length: o.attempts }, (_, i) => ({ host, scenario, attempt: i + 1 }))));
  const outcomes: Outcome[] = [];
  const template = await seededTemplate();
  const worker = async (): Promise<void> => {
    for (let job = jobs.shift(); job && !spend.reached; job = jobs.shift()) {
      const outcome = await play(job, claude, spend, template.name);
      outcomes.push(outcome);
      print(lineFor(outcome));
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  } finally {
    await template.dispose();
  }
  if (spend.reached) print(`Stopped at the US$${spend.limitUsd} limit.`);
  return outcomes;
}

async function main(): Promise<number> {
  const o = readOptions(process.argv.slice(2));
  if (o.list) {
    for (const s of SCENARIOS) print(`${s.id.padEnd(24)} ${s.title} (${s.covers.join(", ")})`);
    return 0;
  }
  const planned = o.scenarios.length * o.attempts;
  print(`${planned * o.hosts.length} conversations with ${o.hosts.join(" and ")}: roughly US$${estimateUsd(o).toFixed(0)}, stopping at US$${o.maxUsd}.`);
  if (!o.yes) { print("Nothing has been sent. Add --yes to run them."); return 0; }
  const claude = new Anthropic({ maxRetries: 5, timeout: 180_000 }); // plays the customer and the judge, whichever host is tested
  const spend = new Spend(o.maxUsd);
  const outcomes = await runAll(o, claude, spend);
  const dir = new URL(`./results/${new Date().toISOString().replace(/[:.]/g, "-")}`, import.meta.url).pathname;
  save(decodeURIComponent(dir), outcomes, planned, spend.usd, spend.usage);
  print(`\n${summary(outcomes, planned, spend.usd)}\nSaved in ${decodeURIComponent(dir)}`);
  return score(outcomes, planned).every((s) => s.gate) && outcomes.length === planned * o.hosts.length ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (e) {
  process.stderr.write(`${e instanceof Error ? e.message : "failed"}\n`);
  process.exitCode = 1;
}
