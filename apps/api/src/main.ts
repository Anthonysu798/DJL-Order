// Process entry: pnpm --filter @maple/app-api dev
import { serve } from "@hono/node-server";
import { createContainer } from "./container.ts";
import { buildApp } from "./http/index.ts";

const deps = createContainer(process.env);
const app = buildApp(deps);
const { bindHost, port } = deps.config;
const server = serve({ fetch: app.fetch, port, hostname: bindHost }, () => {
  deps.logger.info("api.listening", { bind: bindHost, port });
});
deps.fleet.start(); // 09 §11a: one sample a minute for the console's list of running processes
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => void deps.close().finally(() => process.exit(0)));
    // The boards' live streams never end by themselves: requests get 5 s to finish, then the streams are cut and reconnect.
    setTimeout(() => "closeAllConnections" in server && server.closeAllConnections(), 5_000).unref();
  });
}
