/* global process, URL, console, fetch, setTimeout */
// pnpm test:mcp — start the real server, ask the official MCP Inspector CLI for tools/list (W0.4), then make one real
// read-only tools/call against the seeded dev database (W1.4; needs docker compose Postgres + pnpm db:seed).
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const INSPECTOR = "@modelcontextprotocol/inspector@2.19.0"; // pinned; bump with a decision-log entry
const port = process.env.MCP_PORT ?? "4199";
const url = `http://localhost:${port}/mcp`;
const cwd = fileURLToPath(new URL("..", import.meta.url));
const server = spawn("node", ["src/main.ts"], {
  cwd, env: { MAPLE_ENV: "local", ...process.env, MCP_PORT: port, MCP_PUBLIC_URL: url }, stdio: ["ignore", "inherit", "inherit"],
});

async function waitForHealth() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://localhost:${port}/healthz`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("MCP server did not become healthy");
}

try {
  await waitForHealth();
  const out = execFileSync("npx", ["-y", INSPECTOR, "--cli", url, "--method", "tools/list"], { encoding: "utf8", timeout: 120_000 });
  const result = JSON.parse(out);
  if (!Array.isArray(result.tools)) throw new Error(`unexpected Inspector output: ${out.slice(0, 200)}`);
  console.log(`Inspector tools/list OK: ${result.tools.length} tool(s)`);
  const called = execFileSync("npx", [
    "-y", INSPECTOR, "--cli", url, "--method", "tools/call", "--tool-name", "get_menu_item",
    "--tool-arg", "store_slug=boba-lab-king", "--tool-arg", "item_key=classic_milk_tea",
  ], { encoding: "utf8", timeout: 120_000 });
  const item = JSON.parse(called);
  if (item.isError || item.structuredContent?.item_key !== "classic_milk_tea") throw new Error(`tools/call failed: ${called.slice(0, 300)}`);
  console.log(`Inspector tools/call OK: get_menu_item → ${item.structuredContent.option_groups.length} option group(s)`);
} finally {
  server.kill("SIGTERM");
}
