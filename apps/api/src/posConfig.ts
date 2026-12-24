// Square for the api (specs/02 §10.3). It holds no Square secret that could act for a restaurant: connecting uses PKCE, so
// the application id is enough; the signature key only checks events. All of it or none; without it the page says that the
// tablet is the only way. The production environment of Square belongs to our production, and to nothing else.
import { z } from "zod";

const Env = z.object({
  SQUARE_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
  SQUARE_APP_ID: z.string().regex(/^(sandbox-)?sq0id[pb]-[A-Za-z0-9_-]{10,}$/).optional(),
  SQUARE_WEBHOOK_SIGNATURE_KEY: z.string().min(16).optional(),
  /** Exactly the address registered for the event subscription: it is part of what Square signs. */
  SQUARE_WEBHOOK_URL: z.url({ protocol: /^https$/ }).optional(),
});

export interface SquareSettings {
  readonly environment: "sandbox" | "production";
  readonly applicationId: string;
  readonly webhookSignatureKey: string;
  readonly webhookNotificationUrl: string;
}

export function loadSquareEnv(raw: Record<string, string | undefined>, mapleEnv: string): SquareSettings | null {
  const e = Env.parse(Object.fromEntries(Object.entries(raw).filter(([k, v]) => k.startsWith("SQUARE_") && v !== "")));
  if (!e.SQUARE_APP_ID && !e.SQUARE_WEBHOOK_SIGNATURE_KEY && !e.SQUARE_WEBHOOK_URL) return null;
  if (!e.SQUARE_APP_ID || !e.SQUARE_WEBHOOK_SIGNATURE_KEY || !e.SQUARE_WEBHOOK_URL) throw new Error("Square needs SQUARE_APP_ID, SQUARE_WEBHOOK_SIGNATURE_KEY and SQUARE_WEBHOOK_URL together");
  if ((e.SQUARE_ENVIRONMENT === "production") !== (mapleEnv === "production")) throw new Error("SQUARE_ENVIRONMENT=production belongs to MAPLE_ENV=production, and sandbox to everything else");
  return { environment: e.SQUARE_ENVIRONMENT, applicationId: e.SQUARE_APP_ID, webhookSignatureKey: e.SQUARE_WEBHOOK_SIGNATURE_KEY, webhookNotificationUrl: e.SQUARE_WEBHOOK_URL };
}

const DeliverectEnv = z.object({
  DELIVERECT_ENVIRONMENT: z.enum(["staging", "production"]).default("staging"),
  /** Our public address: Deliverect is told where to send each kind of message. */
  DELIVERECT_WEBHOOK_BASE_URL: z.url({ protocol: /^https$/ }).optional(),
  /** Made in our partner account once certified. Deliverect's staging has none and signs with an id from the message, which anybody
   *  can do: without this secret only test restaurants (`review_only`) are listened to, except on a developer's machine and in CI. */
  DELIVERECT_WEBHOOK_SECRET: z.string().min(16).optional(),
});

/** Deliverect for the api (specs/02 §10.5): it takes messages and never sends one, so it holds no client secret. */
export interface DeliverectSettings {
  readonly environment: "staging" | "production";
  /** Origin only, without a slash at the end. */
  readonly webhookBase: string;
  readonly webhookSecret: string | null;
  readonly testStoresOnly: boolean;
}

export function loadDeliverectEnv(raw: Record<string, string | undefined>, mapleEnv: string): DeliverectSettings | null {
  const e = DeliverectEnv.parse(Object.fromEntries(Object.entries(raw).filter(([k, v]) => k.startsWith("DELIVERECT_") && v !== "")));
  if (!e.DELIVERECT_WEBHOOK_BASE_URL && !e.DELIVERECT_WEBHOOK_SECRET) return null;
  if (!e.DELIVERECT_WEBHOOK_BASE_URL) throw new Error("Deliverect needs DELIVERECT_WEBHOOK_BASE_URL");
  if ((e.DELIVERECT_ENVIRONMENT === "production") !== (mapleEnv === "production")) throw new Error("DELIVERECT_ENVIRONMENT=production belongs to MAPLE_ENV=production, and staging to everything else");
  // Without a secret anybody who knows a restaurant's link id could write its menu.
  if (e.DELIVERECT_ENVIRONMENT === "production" && !e.DELIVERECT_WEBHOOK_SECRET) throw new Error("Deliverect in production needs DELIVERECT_WEBHOOK_SECRET");
  return { environment: e.DELIVERECT_ENVIRONMENT, webhookBase: new URL(e.DELIVERECT_WEBHOOK_BASE_URL).origin, webhookSecret: e.DELIVERECT_WEBHOOK_SECRET ?? null,
    testStoresOnly: !e.DELIVERECT_WEBHOOK_SECRET && raw["MAPLE_ENV"] !== "local" && raw["MAPLE_ENV"] !== "ci" }; // said out loud, never assumed
}
