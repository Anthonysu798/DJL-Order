// Calls from courier companies (05 §4.6, M11 §4.6): one address per restaurant account, checked with that account's own
// secret on the exact raw body, not older than five minutes, once per event id. We answer fast; the worker reads the
// delivery again and never uses the status in the call. The answer doesn't say whether an account exists.
import { recordCourierWebhook, type CourierWebhookAnswer } from "@maple/core";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { visitorOf } from "../http/clientIp.ts";
import { knockGate } from "../http/knockGate.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const STATUS: Readonly<Record<CourierWebhookAnswer, 200 | 400 | 401 | 429>> = {
  RECORDED: 200, DUPLICATE: 200, IGNORED: 200, MALFORMED: 400, SIGNATURE: 401, STALE: 401, UNKNOWN_ACCOUNT: 401, OTHER_ACCOUNT: 401, TOO_MANY: 429,
};
/** The only headers a check needs; nothing else of the request is looked at. */
const PROOF = ["x-uber-signature", "x-postmates-signature", "authorization"] as const;

export function courierWebhookRoutes(app: App, services: ApiServices, trustedIpHeader: string | null): void {
  const { couriers } = services;
  if (!couriers) return;
  const gate = knockGate(services.clock);
  app.post("/v1/webhooks/couriers/:accountId", async (c) => {
    const from = visitorOf(c, trustedIpHeader) ?? "unknown";
    const account = c.req.param("accountId").slice(0, 64);
    const knock = gate.enter(from, account);
    if (!knock) return c.json({ received: false }, 429); // RT-080: no read, no body, no log line per knock
    let outcome: Parameters<typeof knock.done>[0] = "UNKNOWN"; // our own failure is nobody's refusal
    try {
      const raw = await c.req.text();
      const headers = Object.fromEntries(PROOF.map((name) => [name, c.req.header(name)]));
      const answer = await recordCourierWebhook(couriers, c.req.param("accountId"), raw, headers);
      const status = STATUS[answer];
      // Late, unreadable or about another account is still a call with the right secret: a company catching up after an outage
      // sends many of those at once and must not shut itself out.
      outcome = answer === "SIGNATURE" || answer === "UNKNOWN_ACCOUNT" ? "REFUSED" : "PROVED";
      c.get("log")?.[status === 200 ? "info" : "warn"]("webhook.courier", { answer });
      return c.json({ received: status === 200 }, status);
    } finally { knock.done(outcome); }
  });
}
