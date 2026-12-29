// Notification and POS environment for the worker (08 §6, 02 §10). AUTH_PEPPER_HEX is the same pepper the API and MCP
// use for guest tokens: the worker needs it only to sign tracking links (`/o/{id}#t=`). Email and texts go to
// Mailpit unless Postmark / Twilio are configured (TODO(product): sender identity, A2P registration).
// Provider settings are all-or-nothing per channel: a half-configured channel is an error, not a silent fallback.
import { z } from "zod";
import type { Duty } from "@maple/core";
import type { Company } from "./companyFooter.ts";

const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MAPLE_ENV: z.enum(["local", "ci", "staging", "production"]).optional(),
  AUTH_PEPPER_HEX: z.string().regex(/^[0-9a-f]{64,}$/).optional(),
  WEB_PUBLIC_ORIGIN: z.string().url().default("http://localhost:3000"),
  MAILPIT_URL: z.string().url().default("http://127.0.0.1:18025"),
  /** Local demos: simulated couriers move by themselves, one step every so many seconds. Off by default (tests move them). */
  MOCK_COURIER_STEP_SECONDS: z.coerce.number().int().min(1).max(600).optional(),
  POSTMARK_SERVER_TOKEN: z.string().min(1).optional(),
  POSTMARK_FROM: z.string().min(3).max(200).optional(),
  POSTMARK_MESSAGE_STREAM: z.string().min(1).default("outbound"),
  /** Who runs DJL Order, at the foot of every email (CASL). Required in production; our repository is public, so it is never in the code. */
  COMPANY_LEGAL_NAME: z.string().trim().min(3).max(200).optional(),
  COMPANY_ADDRESS: z.string().trim().min(10).max(300).optional(),
  SUPPORT_EMAIL: z.email().optional(),
  /** Who is on duty, comma separated: urgent problems go there by email and text (13 §7). Empty = the ADMINs, by email. */
  DUTY_EMAILS: z.string().default(""),
  DUTY_PHONES: z.string().default(""),
  VAPID_PUBLIC_KEY: z.string().regex(/^B[A-Za-z0-9_-]{86}$/).optional(),
  VAPID_PRIVATE_KEY: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional(),
  VAPID_SUBJECT: z.string().regex(/^(mailto:[^@\s]+@[^@\s]+|https:\/\/\S+)$/).optional(),
  TWILIO_ACCOUNT_SID: z.string().regex(/^AC[0-9a-f]{32}$/).optional(),
  TWILIO_API_KEY_SID: z.string().regex(/^SK[0-9a-f]{32}$/).optional(),
  TWILIO_API_KEY_SECRET: z.string().min(16).optional(),
  /** A number of ours that can call. Without it nobody is called; texts and emails go out as before. */
  TWILIO_VOICE_FROM: z.string().regex(/^\+1\d{10}$/).optional(),
  TWILIO_MESSAGING_SERVICE_SID: z.string().regex(/^MG[0-9a-f]{32}$/).optional(),
});

export interface PostmarkEnv { readonly serverToken: string; readonly from: string; readonly messageStream: string }
export interface TwilioEnv { readonly accountSid: string; readonly apiKeySid: string; readonly apiKeySecret: string; readonly messagingServiceSid: string }

/** DJL Order's key pair for browser push messages (07 §7); the API hands the public half to browsers. */
export interface VapidEnv { readonly publicKey: string; readonly privateKey: string; readonly subject: string }

function allOrNone<T extends Record<string, string | undefined>>(channel: string, values: T): { [K in keyof T]: string } | null {
  const present = Object.values(values).filter((v) => v !== undefined).length;
  if (present === 0) return null;
  if (present !== Object.keys(values).length) throw new Error(`${channel} is partly configured: set all of ${Object.keys(values).join(", ")} or none`);
  return values as { [K in keyof T]: string };
}

// Public dev-only value, identical to apps/api and apps/mcp (DEV_PEPPER_HEX); refused outside local/ci.
const DEV_PEPPER_HEX = "6d61706c652d6465762d6f6e6c792d7065707065722d6e6f742d612d736563726574";

export interface WorkerNotifyEnv {
  readonly tokenPepper: Uint8Array;
  readonly webOrigin: string;
  readonly mailpitUrl: string;
  /** Mock POS and Mailpit senders are allowed only here. */
  readonly devShortcuts: boolean;
  /** Set only where devShortcuts is on. */
  readonly mockCourierStepSeconds: number | null;
  readonly postmark: PostmarkEnv | null;
  readonly twilio: TwilioEnv | null;
  readonly voiceFrom: string | null;
  readonly vapid: VapidEnv | null;
  readonly company: Company | null;
  readonly duty: Duty;
}

function loopbackDb(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function loadWorkerNotifyEnv(raw: Record<string, string | undefined>): WorkerNotifyEnv {
  const e = Env.parse(raw);
  // Fail closed (security review M3): without MAPLE_ENV, dev mode is assumed only when the database is on this machine.
  const mapleEnv = e.MAPLE_ENV ?? (e.NODE_ENV !== "production" && loopbackDb(raw.DATABASE_URL) ? "local" : null);
  if (!mapleEnv) throw new Error("Set MAPLE_ENV (local, ci, staging or production)");
  const devShortcuts = (mapleEnv === "local" || mapleEnv === "ci") && e.NODE_ENV !== "production";
  if (!devShortcuts && !e.AUTH_PEPPER_HEX) throw new Error("AUTH_PEPPER_HEX is required outside local development");
  if (!devShortcuts && !e.WEB_PUBLIC_ORIGIN.startsWith("https://")) throw new Error("WEB_PUBLIC_ORIGIN must be https outside local development");
  const pm = allOrNone("Postmark", { serverToken: e.POSTMARK_SERVER_TOKEN, from: e.POSTMARK_FROM });
  const tw = allOrNone("Twilio", {
    accountSid: e.TWILIO_ACCOUNT_SID, apiKeySid: e.TWILIO_API_KEY_SID, apiKeySecret: e.TWILIO_API_KEY_SECRET, messagingServiceSid: e.TWILIO_MESSAGING_SERVICE_SID,
  });
  if (e.TWILIO_VOICE_FROM && !tw) throw new Error("TWILIO_VOICE_FROM needs the other TWILIO_ settings");
  const vapid = allOrNone("Web Push", { publicKey: e.VAPID_PUBLIC_KEY, privateKey: e.VAPID_PRIVATE_KEY, subject: e.VAPID_SUBJECT });
  // Review L7: outside local/ci a worker without an email provider would drop every receipt silently.
  if (!devShortcuts && !pm) throw new Error("POSTMARK_SERVER_TOKEN and POSTMARK_FROM are required outside local development");
  const company = allOrNone("Company", { COMPANY_LEGAL_NAME: e.COMPANY_LEGAL_NAME, COMPANY_ADDRESS: e.COMPANY_ADDRESS, SUPPORT_EMAIL: e.SUPPORT_EMAIL });
  if (mapleEnv === "production" && !company) throw new Error("COMPANY_LEGAL_NAME, COMPANY_ADDRESS and SUPPORT_EMAIL are required in production: every email has to say who sent it");
  const list = (name: string, value: string, shape: RegExp): string[] => value.split(",").map((v) => v.trim()).filter(Boolean).map((v) => {
    if (!shape.test(v)) throw new Error(`${name} has an entry that can't be used`); // never the entry itself: it is somebody's address
    return v;
  });
  const duty = { emails: list("DUTY_EMAILS", e.DUTY_EMAILS, /^[^\s@]+@[^\s@]+\.[^\s@]+$/), phones: list("DUTY_PHONES", e.DUTY_PHONES, /^\+1\d{10}$/) };
  return {
    duty, company: company ? { legalName: company.COMPANY_LEGAL_NAME, address: company.COMPANY_ADDRESS, email: company.SUPPORT_EMAIL } : null,
    tokenPepper: Buffer.from(e.AUTH_PEPPER_HEX ?? DEV_PEPPER_HEX, "hex"), webOrigin: e.WEB_PUBLIC_ORIGIN, mailpitUrl: e.MAILPIT_URL, devShortcuts,
    mockCourierStepSeconds: devShortcuts ? e.MOCK_COURIER_STEP_SECONDS ?? null : null,
    postmark: pm ? { ...pm, messageStream: e.POSTMARK_MESSAGE_STREAM } : null, twilio: tw, voiceFrom: e.TWILIO_VOICE_FROM ?? null, vapid,
  };
}
