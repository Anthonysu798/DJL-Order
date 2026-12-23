// Providers for the codes the API sends itself (sign-in email SEC-014, store phone SMS 08 §3). Same variables as the
// worker (its notifyConfig.ts). All-or-nothing per provider; outside local/ci the email provider is required, because
// without it nobody can sign in. Without Twilio the phone check answers "unavailable" instead of pretending.
import { z } from "zod";

const Env = z.object({
  POSTMARK_SERVER_TOKEN: z.string().min(1).optional(),
  POSTMARK_FROM: z.string().min(3).max(200).optional(),
  POSTMARK_MESSAGE_STREAM: z.string().min(1).default("outbound"),
  TWILIO_ACCOUNT_SID: z.string().regex(/^AC[0-9a-f]{32}$/).optional(),
  TWILIO_API_KEY_SID: z.string().regex(/^SK[0-9a-f]{32}$/).optional(),
  TWILIO_API_KEY_SECRET: z.string().min(16).optional(),
  TWILIO_MESSAGING_SERVICE_SID: z.string().regex(/^MG[0-9a-f]{32}$/).optional(),
});

export interface ApiNotifyEnv {
  readonly postmark: { readonly serverToken: string; readonly from: string; readonly messageStream: string } | null;
  readonly twilio: { readonly accountSid: string; readonly apiKeySid: string; readonly apiKeySecret: string; readonly messagingServiceSid: string } | null;
}

export function loadApiNotifyEnv(raw: Record<string, string | undefined>, devShortcuts: boolean): ApiNotifyEnv {
  const e = Env.parse(raw);
  const mail = [e.POSTMARK_SERVER_TOKEN, e.POSTMARK_FROM];
  if (mail.some(Boolean) && !mail.every(Boolean)) throw new Error("Postmark is partly configured: set POSTMARK_SERVER_TOKEN and POSTMARK_FROM or neither");
  const sms = [e.TWILIO_ACCOUNT_SID, e.TWILIO_API_KEY_SID, e.TWILIO_API_KEY_SECRET, e.TWILIO_MESSAGING_SERVICE_SID];
  if (sms.some(Boolean) && !sms.every(Boolean)) throw new Error("Twilio is partly configured: set all four TWILIO_ variables or none");
  const postmark = e.POSTMARK_SERVER_TOKEN && e.POSTMARK_FROM
    ? { serverToken: e.POSTMARK_SERVER_TOKEN, from: e.POSTMARK_FROM, messageStream: e.POSTMARK_MESSAGE_STREAM } : null;
  if (!devShortcuts && !postmark) throw new Error("POSTMARK_SERVER_TOKEN and POSTMARK_FROM are required outside local development");
  const twilio = e.TWILIO_ACCOUNT_SID && e.TWILIO_API_KEY_SID && e.TWILIO_API_KEY_SECRET && e.TWILIO_MESSAGING_SERVICE_SID
    ? { accountSid: e.TWILIO_ACCOUNT_SID, apiKeySid: e.TWILIO_API_KEY_SID, apiKeySecret: e.TWILIO_API_KEY_SECRET, messagingServiceSid: e.TWILIO_MESSAGING_SERVICE_SID } : null;
  return { postmark, twilio };
}
