// A phone call that reads one sentence aloud, twice (08 §4.4): a restaurant whose tablet nobody looks at. Same account and API key as
// our texts; `From` has to be a number we own, a Messaging Service can't call.
// Docs (read 2026-12-28): twilio.com/docs/voice/api/call-resource · /docs/voice/twiml/say/text-speech · /docs/api/errors/21211
import { NotifyProviderError, postOrUnknown } from "./notifyError.ts";
import type { NotificationSender, OutboundMessage } from "./types.ts";

export interface TwilioCallConfig { readonly accountSid: string; readonly apiKeySid: string; readonly apiKeySecret: string; readonly from: string; readonly timeoutMs?: number }

/** Twilio's names for our languages: Mandarin is "cmn", not "zh". */
const VOICES: Readonly<Record<string, { readonly language: string; readonly voice: string }>> = {
  "en-CA": { language: "en-US", voice: "Polly.Joanna" }, "fr-CA": { language: "fr-CA", voice: "Polly.Chantal" },
  "zh-Hans": { language: "cmn-CN", voice: "Polly.Zhiyu-Neural" }, "zh-Hant": { language: "cmn-TW", voice: "Google.cmn-TW-Standard-A" },
};
const RING_SECONDS = 25; // most voicemail answers after that, and a machine helps nobody
/** About the called number itself. Everything else (21215 countries, 21216 blocked, 21219 trial) is our own set-up. */
const NUMBER_CODES = new Set([21211, 21214, 21217]);

const xml = (s: string) => s.replace(/[\p{Cc}]/gu, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function twilioCaller(config: TwilioCallConfig, fetchImpl: typeof fetch = fetch): NotificationSender {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Calls.json`;
  const auth = `Basic ${Buffer.from(`${config.apiKeySid}:${config.apiKeySecret}`).toString("base64")}`;
  return {
    supports: (channel) => channel === "VOICE",
    async send(m: OutboundMessage) {
      if (!/^\+1[2-9]\d{9}$/.test(m.to)) throw new NotifyProviderError("REJECTED", "twilio", "not_north_american"); // a call elsewhere is a typo or a cost attack
      const v = VOICES[m.locale ?? "en-CA"] ?? { language: "en-US", voice: "Polly.Joanna" };
      const twiml = `<Response><Pause length="1"/><Say language="${v.language}" voice="${v.voice}" loop="2">${xml(m.body)}</Say></Response>`;
      if (twiml.length > 4000) throw new NotifyProviderError("REJECTED", "twilio", "body_too_long");
      const res = await postOrUnknown("twilio", () => fetchImpl(url, {
        method: "POST", headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, signal: AbortSignal.timeout(config.timeoutMs ?? 15_000),
        body: new URLSearchParams({ To: m.to, From: config.from, Twiml: twiml, Timeout: String(RING_SECONDS) }).toString(),
      }));
      const body = (await res.json().catch(() => ({}))) as { sid?: unknown; code?: unknown };
      const code = typeof body.code === "number" ? body.code : null;
      if (!res.ok) throw new NotifyProviderError(code !== null && NUMBER_CODES.has(code) ? "REJECTED" : res.status >= 500 ? "UNKNOWN" : "TRANSIENT", "twilio", code === null ? `http_${res.status}` : String(code));
      if (typeof body.sid !== "string") throw new NotifyProviderError("UNKNOWN", "twilio", "no_sid");
      return { providerMessageId: body.sid };
    },
  };
}
