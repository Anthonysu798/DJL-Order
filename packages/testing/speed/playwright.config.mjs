// The last step of pnpm test:speed: serves the build and times the first open of a link (links.speed.ts).
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.speed\.ts$/,
  timeout: 120_000,
  workers: 1,
  reporter: [["list"]],
  outputDir: "../../../.e2e-results",
  webServer: { command: "pnpm --filter @maple/app-web exec next start -p 3100", url: "http://localhost:3100/offline", cwd: "../../..", reuseExistingServer: false },
});
