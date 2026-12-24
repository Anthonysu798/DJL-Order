// Square for the worker (specs/02 §10.3): menus, tickets, renewing and ending permissions. It never checks an event, so it
// has no signature key; the application secret is needed only to end a permission and lives only here.
import { z } from "zod";

const Tier = z.object({
  MAPLE_ENV: z.enum(["local", "ci", "staging", "production"]).optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});
const tierOf = (e: z.infer<typeof Tier>): string => e.MAPLE_ENV ?? (e.NODE_ENV === "production" ? "production" : "local");

const Env = Tier.extend({
  SQUARE_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
  SQUARE_APP_ID: z.string().regex(/^(sandbox-)?sq0id[pb]-[A-Za-z0-9_-]{10,}$/).optional(),
  SQUARE_APP_SECRET: z.string().min(16).optional(),
});

export interface SquareWorkerSettings { readonly environment: "sandbox" | "production"; readonly applicationId: string; readonly applicationSecret: string }

export function loadSquareWorkerEnv(raw: Record<string, string | undefined>): SquareWorkerSettings | null {
  const e = Env.parse(Object.fromEntries(Object.entries(raw).filter(([k, v]) => !k.startsWith("SQUARE_") || v !== "")));
  if (!e.SQUARE_APP_ID && !e.SQUARE_APP_SECRET) return null;
  if (!e.SQUARE_APP_ID || !e.SQUARE_APP_SECRET) throw new Error("Square needs SQUARE_APP_ID and SQUARE_APP_SECRET together");
  if ((e.SQUARE_ENVIRONMENT === "production") !== (tierOf(e) === "production")) throw new Error("SQUARE_ENVIRONMENT=production belongs to MAPLE_ENV=production, and sandbox to everything else");
  return { environment: e.SQUARE_ENVIRONMENT, applicationId: e.SQUARE_APP_ID, applicationSecret: e.SQUARE_APP_SECRET };
}

const DeliverectEnv = Tier.extend({
  DELIVERECT_ENVIRONMENT: z.enum(["staging", "production"]).default("staging"),
  /** The "scope" they give a channel: one lowercase word, part of every order's address. */
  DELIVERECT_CHANNEL_NAME: z.string().regex(/^[a-z0-9]{2,60}$/).optional(),
  DELIVERECT_CLIENT_ID: z.string().min(8).optional(),
  DELIVERECT_CLIENT_SECRET: z.string().min(16).optional(),
});

/** Deliverect for the worker (specs/02 §10.5): sending and canceling orders, with DJL Order's one pair of keys. */
export interface DeliverectWorkerSettings { readonly environment: "staging" | "production"; readonly channelName: string; readonly clientId: string; readonly clientSecret: string }

export function loadDeliverectWorkerEnv(raw: Record<string, string | undefined>): DeliverectWorkerSettings | null {
  const e = DeliverectEnv.parse(Object.fromEntries(Object.entries(raw).filter(([k, v]) => !k.startsWith("DELIVERECT_") || v !== "")));
  if (!e.DELIVERECT_CHANNEL_NAME && !e.DELIVERECT_CLIENT_ID && !e.DELIVERECT_CLIENT_SECRET) return null;
  if (!e.DELIVERECT_CHANNEL_NAME || !e.DELIVERECT_CLIENT_ID || !e.DELIVERECT_CLIENT_SECRET) throw new Error("Deliverect needs DELIVERECT_CHANNEL_NAME, DELIVERECT_CLIENT_ID and DELIVERECT_CLIENT_SECRET together");
  if ((e.DELIVERECT_ENVIRONMENT === "production") !== (tierOf(e) === "production")) throw new Error("DELIVERECT_ENVIRONMENT=production belongs to MAPLE_ENV=production, and staging to everything else");
  return { environment: e.DELIVERECT_ENVIRONMENT, channelName: e.DELIVERECT_CHANNEL_NAME, clientId: e.DELIVERECT_CLIENT_ID, clientSecret: e.DELIVERECT_CLIENT_SECRET };
}
