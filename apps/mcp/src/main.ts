// Process entry: pnpm --filter @maple/app-mcp dev
import { serve } from "@hono/node-server";
import { createContainer } from "./container.ts";
import { buildApp } from "./http/index.ts";

const deps = createContainer(process.env);
const app = buildApp(deps);
const { bindHost, port, publicUrl } = deps.config;
const server = serve({ fetch: app.fetch, port, hostname: bindHost }, () => {
  deps.logger.info("mcp.listening", { bind: bindHost, port, path: publicUrl.pathname });
});
deps.fleet.start(); // 09 §11a: one sample a minute for the console's list of running processes
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.close(() => void deps.close().finally(() => process.exit(0))));
