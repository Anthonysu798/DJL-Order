// pnpm test:speed loads the built site on a slow phone and holds each customer page to its budget (07 §6, AT-115).
// This first step makes a checkout and a paid order to look at, over the local API and worker with mock payments (as
// test:e2e does). Lighthouse CI then serves the build on its own port and measures it (lighthouserc.mjs).
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { freshStack } from "../e2e/localStack.ts";
import { openCheckout, paidOrder } from "./samples.ts";

const SITE = "http://localhost:3100"; // lighthouserc.mjs serves the build there
await freshStack();
const checkout = await openCheckout();
const paths = ["/", "/restaurants", "/search", "/s/boba-lab-king", `/c/${checkout.id}`, await paidOrder()];
await writeFile(join(import.meta.dirname, "targets.json"), JSON.stringify({ urls: paths.map((p) => SITE + p), cookie: checkout.cookie, chrome: chromium.executablePath() }));
