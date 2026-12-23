// Guest checkout e2e against the running dev stack (pnpm dev + the worker, PAYMENTS_ADAPTER=mock). specs/12 §3:
// one flow at 375 px and 1280 px, English light and Chinese dark, with axe on every page we land on.
// Pinned to @playwright/test 1.58.2 to reuse the Chromium build already on dev machines (DECISIONS-LOG 2026-12-20).
import { defineConfig, devices } from "@playwright/test";

const desktop = { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } };
const mobile = { ...devices["Pixel 7"], viewport: { width: 375, height: 812 } };

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.e2e\.ts$/,
  globalSetup: "./globalSetup.ts",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "../../../.e2e-results",
  use: { baseURL: process.env["E2E_WEB_URL"] ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    { name: "en-light-375", use: { ...mobile, locale: "en-CA", colorScheme: "light" } },
    { name: "en-light-1280", use: { ...desktop, locale: "en-CA", colorScheme: "light" } },
    { name: "zh-dark-375", use: { ...mobile, locale: "zh-CN", colorScheme: "dark" } },
    { name: "zh-dark-1280", use: { ...desktop, locale: "zh-CN", colorScheme: "dark" } },
  ],
});
