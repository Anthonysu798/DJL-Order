// Codes the API sends itself: the sign-in email (SEC-014) and the store phone text (08 §3 step 3) and the driver's
// phone text (05 §5), in the language of
// the page that asked (M8, 07 §8). Copy lives in @maple/i18n; an unknown locale falls back to en-CA. The code is the
// only variable. Neither the address nor the code is ever logged.
import { AppError } from "@maple/contracts";
import { getTranslator, isLocale } from "@maple/i18n/server";

/** What the notification adapters offer (container.ts wires Postmark/Twilio or Mailpit); declared here so this file needs no adapter. */
export interface CodeTransport {
  supports(channel: "EMAIL" | "SMS"): boolean;
  send(m: { channel: "EMAIL" | "SMS"; to: string; subject: string | null; body: string; idempotencyKey: string }): Promise<unknown>;
}

const translator = (locale: string) => getTranslator(isLocale(locale) ? locale : "en-CA");

export function codeSender(transport: CodeTransport, newKey: () => string) {
  return {
    async sendSignInCode({ to, code, locale }: { to: string; code: string; locale: string }): Promise<void> {
      const t = translator(locale);
      await transport.send({ channel: "EMAIL", to, subject: t("auth.codeEmail.subject"), body: t("auth.codeEmail.body", { code }), idempotencyKey: newKey() });
    },
    async sendStorePhoneCode({ to, code, locale, challengeId, alertsFor }: { to: string; code: string; locale: string; challengeId: string; alertsFor?: string }): Promise<void> {
      if (!transport.supports("SMS")) throw new AppError("PROVIDER_UNAVAILABLE", "Text messages are not available right now. Try again later.");
      await transport.send({ channel: "SMS", to, subject: null, body: alertsFor ? translator(locale)("auth.phoneCode.alerts", { code, store: alertsFor }) : translator(locale)("auth.phoneCode.sms", { code }), idempotencyKey: `store-phone:${challengeId}` });
    },
    async sendDriverCode({ to, code, locale, store, challengeId }: { to: string; code: string; locale: string; store: string; challengeId: string }): Promise<void> {
      if (!transport.supports("SMS")) throw new AppError("PROVIDER_UNAVAILABLE", "Text messages are not available right now. Try again later.");
      await transport.send({ channel: "SMS", to, subject: null, body: translator(locale)("driver.codeSms", { code, store }), idempotencyKey: `driver-phone:${challengeId}` });
    },
  };
}
