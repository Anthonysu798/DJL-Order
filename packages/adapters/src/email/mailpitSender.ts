// Local-dev email: messages go to Mailpit (docker compose, http://127.0.0.1:18025) so nothing leaves the machine.
// API: POST /api/v1/send (https://mailpit.axllent.org/docs/api-v1/view.html#post-/api/v1/send).
// Plain text only, already written in the recipient's language by the caller (copy lives in @maple/i18n, M8).
// Never logs the address or the body. Production uses the Postmark adapter (specs/13).

export interface TextEmail { readonly to: string; readonly subject: string; readonly text: string }

export function mailpitSender(baseUrl: string, fetchImpl: typeof fetch = fetch) {
  return {
    async sendText(m: TextEmail): Promise<void> {
      const res = await fetchImpl(new URL("/api/v1/send", baseUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(3000),
        body: JSON.stringify({ From: { Email: "no-reply@maple.test", Name: "DJL Order" }, To: [{ Email: m.to }], Subject: m.subject, Text: m.text }),
      });
      if (!res.ok) throw new Error(`mail send failed with HTTP ${res.status}`);
    },
  };
}
