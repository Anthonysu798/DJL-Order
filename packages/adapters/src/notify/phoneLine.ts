// What kind of line a phone number is (M11 §4.4): an invited friend confirms a mobile number, and internet numbers, which cost
// nothing to make, are refused. Anything we can't find out is UNKNOWN: a person looks at it, nobody is turned away for it.
// Docs (read 2026-12-24): https://www.twilio.com/docs/lookup/v2-api/line-type-intelligence. "Canadian phone numbers require
// special approval" from Twilio; until then it answers error 60601, which is UNKNOWN here.
export type PhoneLine = "MOBILE" | "INTERNET" | "OTHER" | "UNKNOWN";
export interface PhoneLineLookup { lineOf(e164: string): Promise<PhoneLine> }

export interface TwilioLookupConfig { readonly apiKeySid: string; readonly apiKeySecret: string; readonly timeoutMs?: number }

const KINDS: Readonly<Record<string, PhoneLine>> = {
  mobile: "MOBILE", personal: "MOBILE", fixedVoip: "INTERNET", nonFixedVoip: "INTERNET", landline: "OTHER", tollFree: "OTHER", premium: "OTHER", sharedCost: "OTHER", uan: "OTHER", voicemail: "OTHER", pager: "OTHER",
};

/** Never throws and never logs the number. */
export function twilioPhoneLine(config: TwilioLookupConfig, fetchImpl: typeof fetch = fetch): PhoneLineLookup {
  const auth = `Basic ${Buffer.from(`${config.apiKeySid}:${config.apiKeySecret}`).toString("base64")}`;
  return {
    async lineOf(e164) {
      if (!/^\+[1-9]\d{6,14}$/.test(e164)) return "UNKNOWN";
      try {
        const res = await fetchImpl(`https://lookups.twilio.com/v2/PhoneNumbers/${encodeURIComponent(e164)}?Fields=line_type_intelligence`,
          { headers: { Authorization: auth, Accept: "application/json" }, signal: AbortSignal.timeout(config.timeoutMs ?? 5_000) });
        if (!res.ok) return "UNKNOWN";
        const body = (await res.json()) as { line_type_intelligence?: { type?: unknown } | null };
        const type = body.line_type_intelligence?.type;
        return typeof type === "string" ? KINDS[type] ?? "UNKNOWN" : "UNKNOWN";
      } catch {
        return "UNKNOWN";
      }
    },
  };
}

/** Local and CI: +1 416 555 01xx numbers are mobile, the ones ending in 99 are internet numbers, everything else is unknown. */
export const mockPhoneLine = (): PhoneLineLookup => ({
  lineOf: async (e164) => (e164.endsWith("99") ? "INTERNET" : /^\+1\d{3}55501\d{2}$/.test(e164) ? "MOBILE" : "UNKNOWN"),
});
