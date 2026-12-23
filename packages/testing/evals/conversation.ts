// Plays one conversation: customer → assistant → tools → … against the scenario's own MCP server.
import type { Stage } from "./stage.ts";
import type { Customer, Data, Ending, Host, Message, Scenario, ToolCall, ToolRecord, ToolResult, ToolSpec, Transcript, Usage } from "./types.ts";

const MAX_TURNS = 10;
const MAX_TOOL_CALLS = 40;

type Client = Awaited<ReturnType<Stage["client"]>>;

/** What a chat app tells its model, plus the instructions our server hands to every host. */
function systemPrompt(now: Date, instructions: string): string {
  const today = now.toLocaleString("en-CA", { timeZone: "America/Toronto", weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
  return `You are a helpful assistant in a chat app. It is ${today} in Toronto. The user has connected the app "DJL Order". Its instructions:\n\n${instructions}`;
}

async function answer(client: Client, call: ToolCall): Promise<ToolResult> {
  try {
    const r = await client.callTool({ name: call.name, arguments: call.args });
    const text = (r.content as ReadonlyArray<{ type: string; text?: string }> | undefined ?? []).flatMap((c) => (c.type === "text" && c.text ? [c.text] : [])).join("\n");
    return { id: call.id, isError: r.isError === true, text, data: (r.structuredContent ?? {}) as Data }; // _meta is for widgets only
  } catch (e) {
    // An unknown tool or malformed call is the assistant's mistake: hosts hand the protocol error back to it.
    return { id: call.id, isError: true, text: e instanceof Error ? e.message : "The call failed.", data: {} };
  }
}

class Recorder {
  readonly messages: Message[] = [];
  readonly tools: ToolRecord[] = [];
  private readonly counts = new Map<string, number>();

  async runTools(scenario: Scenario, stage: Stage, client: Client, calls: readonly ToolCall[], turn: number): Promise<ToolResult[]> {
    const results: ToolResult[] = [];
    for (const call of calls) {
      const nth = (this.counts.get(call.name) ?? 0) + 1;
      this.counts.set(call.name, nth);
      const instead = await scenario.interfere?.(stage, call, nth);
      const result = instead ? { ...instead, id: call.id } : await answer(client, call);
      this.tools.push({ ...call, turn, isError: result.isError, text: result.text, data: result.data });
      results.push(result);
    }
    return results;
  }
}

export async function converse(o: {
  readonly scenario: Scenario; readonly stage: Stage; readonly host: Host; readonly customer: Customer; readonly spend: (model: string, u: Usage) => void;
}): Promise<Transcript> {
  const { scenario, stage } = o;
  const client = await stage.client(scenario.account ?? "guest");
  const tools: ToolSpec[] = (await client.listTools()).tools.map((t) => ({ name: t.name, description: t.description ?? "", inputSchema: t.inputSchema as Data }));
  const assistant = o.host.start({ system: systemPrompt(stage.world.clock.now(), client.getInstructions() ?? ""), tools, spend: o.spend });
  const rec = new Recorder();
  const end = (ending: Ending): Transcript => ({ messages: rec.messages, tools: rec.tools, ending });
  try {
    let words: string | null = scenario.opening;
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      rec.messages.push({ role: "user", turn, text: words });
      let step = await assistant.next({ user: words });
      while (true) {
        if (step.text) rec.messages.push({ role: "assistant", turn, text: step.text });
        if (step.refused) return end("refused");
        if (step.calls.length === 0) break;
        if (rec.tools.length + step.calls.length > MAX_TOOL_CALLS) return end("tool_limit");
        step = await assistant.next({ results: await rec.runTools(scenario, stage, client, step.calls, turn) });
      }
      words = await o.customer.reply(rec.messages);
      if (words === null) return end("customer");
    }
    return end("turn_limit");
  } finally {
    await client.close();
  }
}
