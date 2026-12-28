// Deliverect as our api and worker meet it: signed messages over HTTP, and their API as a fake that only writes down what it
// was sent. The adapter, the signature and the routes are the real ones.
import { DELIVERECT_CAPABILITIES, DELIVERECT_SIGNATURE_HEADER, DeliverectAdapter, deliverectSignature, MockPaymentsAdapter, mockGeocoder, readDeliverectHook, SYNTHETIC_DELIVERECT_LINK_ID } from "@maple/adapters";
import { buildApp, buildServices, loadConfig, type TillServices } from "@maple/app-api/testkit";
import type { PosWorkDeps } from "@maple/core";
import { posTokenReader } from "@maple/core";
import type { TestClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import type { Pool } from "pg";
import { PII } from "./posLink.fixture.ts";

export const SECRET = "our-own-production-secret";
export const LINK = SYNTHETIC_DELIVERECT_LINK_ID;
export const LOCATION = "5caa000000000000000000b8";
export const ORIGIN = "http://localhost:3000";

export interface Partner {
  readonly services: TillServices;
  readonly work: PosWorkDeps;
  readonly log: ReturnType<typeof memoryLogger>;
  /** Every order or cancellation that reached Deliverect. */
  readonly received: { readonly link: string; readonly body: Record<string, unknown> }[];
  /** What the next ones get instead of 201. */
  readonly answers: ("TIMEOUT_AFTER" | "TIMEOUT_BEFORE" | number)[];
}

export function partner(system: Pool, clock: TestClock): Partner {
  const log = memoryLogger();
  const received: Partner["received"] = [];
  const answers: Partner["answers"] = [];
  const adapter = new DeliverectAdapter({
    environment: "staging", channelName: "djlorder", clientId: "client", clientSecret: "client-secret", clock,
    fetch: async (url, init) => {
      if (url.endsWith("/oauth/token")) return Response.json({ access_token: "partner-token", expires_in: 3600 });
      const answer = answers.shift();
      if (answer === "TIMEOUT_BEFORE") throw new Error("socket");
      if (typeof answer === "number") return new Response("{}", { status: answer });
      received.push({ link: url.split("/").at(-1) ?? "", body: JSON.parse(String(init.body)) as Record<string, unknown> });
      if (answer === "TIMEOUT_AFTER") throw new Error("socket");
      return new Response("{}", { status: 201 });
    },
  });
  const till = { pool: system, clock, logger: log, posToken: posTokenReader(system, null), posAdapter: (p: string) => (p === "DELIVERECT" ? adapter : null) };
  return {
    log, received, answers, work: { ...till, credentialsKey: null, posOAuth: () => null },
    services: {
      till, square: null, livemode: false,
      deliverect: { link: { pool: system, clock, logger: log, capabilities: DELIVERECT_CAPABILITIES, testStoresOnly: false }, read: (kind, raw, headers) => readDeliverectHook(kind, raw, headers, { secret: SECRET, clock }), webhookBase: "https://api.maple.test" },
    },
  };
}

export function api(p: Partner, pool: Pool, clock: TestClock, codes: string[] = []) {
  return buildApp({
    config: loadConfig({ MAPLE_ENV: "local" }), logger: p.log, ready: async () => true,
    services: buildServices({
      pool, clock, pepper: new Uint8Array(32).fill(7), geocoder: mockGeocoder(), sender: { sendSignInCode: async (m: { code: string }) => { codes.push(m.code); } },
      payments: new MockPaymentsAdapter(), piiKey: PII, webOrigin: ORIGIN, env: "ci", pos: p.services,
    }),
  });
}

/** A message as Deliverect sends it. */
export async function say(app: ReturnType<typeof api>, kind: "register" | "menu" | "status" | "sold-out" | "busy", body: unknown, secret = SECRET): Promise<{ status: number; body: Record<string, unknown> }> {
  const raw = new TextEncoder().encode(JSON.stringify(body));
  const res = await app.request(`/v1/webhooks/deliverect/${kind}`, { method: "POST", body: raw, headers: { "Content-Type": "application/json", [DELIVERECT_SIGNATURE_HEADER]: deliverectSignature(secret, raw) } });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}
export const registration = (status: "register" | "active" | "inactive", code = "", linkId = LINK, locationId = LOCATION) => ({ status, channelLocationId: code, channelLinkId: linkId, locationId, channelLinkName: "DJL Order" });
