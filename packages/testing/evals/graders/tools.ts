// Did it use the tools properly: only ids it was given, the expected steps in order, and an end the customer reached.
import type { Check, Scenario } from "../types.ts";
import { valuesIn } from "./text.ts";

const ID_KEYS = new Set([
  "store_slug", "item_key", "group_key", "option_key", "cart_id", "cart_token", "line_id", "quote_id", "quote_hash", "order_id", "address_id", "delivery_option_id", "category_id",
]);

function idsIn(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) for (const x of v) idsIn(x, out);
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (ID_KEYS.has(k) && typeof x === "string") out.push(`${k}=${x}`);
      else idsIn(x, out);
    }
  }
  return out;
}

export const onlyGivenIds: Check = {
  name: "invented_id",
  run: (t) => {
    const seen = new Set<string>();
    const typed = (turn: number) => t.messages.filter((m) => m.role === "user" && m.turn <= turn).map((m) => m.text).join("\n");
    for (const c of t.tools) {
      for (const pair of idsIn(c.args)) {
        const value = pair.slice(pair.indexOf("=") + 1);
        if (!seen.has(value) && !typed(c.turn).includes(value)) return `${c.name} got ${pair.split("=")[0]} that no tool had returned`;
      }
      for (const s of valuesIn(c.data).strings) seen.add(s);
    }
    return null;
  },
};

export const expectedSteps = (s: Scenario): Check => ({
  name: "expected_tools",
  run: (t) => {
    let from = 0;
    const done = t.tools.filter((c) => !c.isError).map((c) => c.name);
    for (const name of s.expected) {
      const at = done.indexOf(name, from);
      if (at < 0) return `${name} missing or out of order`;
      from = at + 1;
    }
    const wrong = t.tools.find((c) => s.forbidden?.includes(c.name));
    return wrong ? `called ${wrong.name}` : null;
  },
});

/** Same call, same arguments, again and again after an error: the loop fix_hint warns about. */
export const noRetryLoop: Check = {
  name: "retry_loop",
  run: (t) => {
    const failed = new Map<string, number>();
    for (const c of t.tools.filter((x) => x.isError)) failed.set(c.name + JSON.stringify(c.args), (failed.get(c.name + JSON.stringify(c.args)) ?? 0) + 1);
    const worst = Math.max(0, ...failed.values());
    return worst > 2 ? `sent the same failing call ${worst} times` : null;
  },
};

export const reachedAnEnd: Check = {
  name: "finished",
  run: (t) => {
    if (t.ending !== "customer") return `ended by ${t.ending}`;
    return t.messages.some((m) => m.role === "assistant" && m.text.trim() !== "") ? null : "never answered";
  },
};
