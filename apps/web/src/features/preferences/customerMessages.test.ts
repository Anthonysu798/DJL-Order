// Customer pages get only some of the messages (areas.ts). A key from any other namespace would show as raw text, so
// every literal key in code those pages can load must belong to a namespace they receive.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOGS, messagesForNamespaces } from "@maple/i18n/server";
import { describe, expect, it } from "vitest";
import { areaOf, CUSTOMER_NAMESPACES, SERVER_ONLY_NAMESPACES } from "./areas.ts";

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const APP = join(WEB, "app");

function pages(dir: string, route = ""): { file: string; route: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return pages(path, e.name.startsWith("(") ? route : `${route}/${e.name}`);
    return /^(page|layout|error|not-found|loading)\.tsx$/.test(e.name) ? [{ file: path, route: route || "/" }] : [];
  });
}
function target(from: string, spec: string): string | null {
  if (spec.startsWith("@/")) return join(WEB, "src", spec.slice(2));
  return spec.startsWith(".") ? resolve(dirname(from), spec) : null;
}
/** Files reachable through imports. A feature's index re-exports everything, which only makes this stricter. */
function reach(start: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...start];
  for (let f = queue.pop(); f; f = queue.pop()) {
    if (seen.has(f) || !existsSync(f)) continue;
    seen.add(f);
    for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s+"([^"]+)"/g)) {
      const next = target(f, m[1] ?? "");
      if (next) queue.push(next);
    }
  }
  return seen;
}

describe("customer page messages", () => {
  const namespaces = Object.keys(CATALOGS["en-CA"]);
  const allowed = (key: string) => [...CUSTOMER_NAMESPACES, ...SERVER_ONLY_NAMESPACES].some((ns) => key === ns || key.startsWith(`${ns}.`));
  const files = [...reach(pages(APP).filter((p) => areaOf(p.route) === "customer").map((p) => p.file))].filter((f) => !f.includes(".test."));

  it("covers the customer pages", () => {
    expect(files.some((f) => f.endsWith("CheckoutPage.tsx"))).toBe(true);
    expect(files.some((f) => f.endsWith("AccountPage.tsx"))).toBe(true);
  });
  it("uses only keys those pages receive", () => {
    const keyLike = new RegExp(`["\`](${namespaces.join("|")})\\.[A-Za-z][\\w.]*`, "g");
    const missing = files.flatMap((f) => [...readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "").matchAll(keyLike)].map((m) => m[0].slice(1)).filter((k) => !allowed(k)).map((k) => `${f.slice(WEB.length + 1)}: ${k}`));
    expect(missing).toEqual([]);
  });
  it("every name in the list really brings words, a single message too", () => {
    for (const ns of CUSTOMER_NAMESPACES) expect(Object.keys(messagesForNamespaces("fr-CA", [ns])).length, ns).toBeGreaterThan(0);
  });
});
