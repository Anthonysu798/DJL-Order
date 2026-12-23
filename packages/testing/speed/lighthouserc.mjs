// Page budgets of specs/07 §6 on Lighthouse's default phone: a mid-range device on slow 4G, median of three loads.
// A lab run has nobody tapping, so blocking time stands in for INP. Sizes are bytes as sent (gzip); an old-browser
// polyfill that current phones never download does not count. Stripe.js is not part of the mock checkout.
// Checkout is loaded here as on a reload (its link works once); links.speed.ts times the first open of both kinds of link.
// speed/prepare.ts writes targets.json: the addresses, the checkout page's cookie and the browser to use.
// Docs: https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/configuration.md
import { readFileSync } from "node:fs";
import { join } from "node:path";

const targets = JSON.parse(readFileSync(join(import.meta.dirname, "targets.json"), "utf8"));
const KB = 1024;
const FRAMEWORK_KB = 110; // React and the Next runtime, on every page; the budgets are what a page adds (DECISIONS-LOG 2026-12-21)
const budget = (matchingUrlPattern, lcpMs, scriptKb) => ({
  matchingUrlPattern,
  assertions: {
    "largest-contentful-paint": ["error", { maxNumericValue: lcpMs, aggregationMethod: "median" }],
    "total-blocking-time": ["error", { maxNumericValue: 200, aggregationMethod: "median" }],
    "cumulative-layout-shift": ["error", { maxNumericValue: 0.05, aggregationMethod: "median" }],
    "resource-summary:script:size": ["error", { maxNumericValue: (FRAMEWORK_KB + scriptKb) * KB, aggregationMethod: "median" }],
  },
});

export default {
  ci: {
    collect: {
      url: targets.urls,
      chromePath: targets.chrome,
      startServerCommand: "pnpm --filter @maple/app-web exec next start -p 3100",
      startServerReadyPattern: "Ready in",
      numberOfRuns: 3,
      settings: { onlyCategories: ["performance"], chromeFlags: "--headless=new", extraHeaders: JSON.stringify({ Cookie: targets.cookie }) },
    },
    assert: {
      assertMatrix: [
        budget("^https?://[^/]+/$", 1_800, 90),
        budget("^https?://[^/]+/(search|s/)", 2_200, 140),
        budget("^https?://[^/]+/c/", 2_000, 170),
        budget("^https?://[^/]+/o/", 2_000, 120),
      ],
    },
    upload: { target: "filesystem", outputDir: "../../.speed-results" },
  },
};
