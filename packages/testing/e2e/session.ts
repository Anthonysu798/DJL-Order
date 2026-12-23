// Sign-in and API calls for browser tests. Everything runs inside the page, so cookies and CSRF behave exactly as they
// do for a person; codes are read from the local Mailpit (test mail only, local stack only).
import { expect, type Page } from "@playwright/test";

const MAILPIT = process.env["E2E_MAILPIT_URL"] ?? "http://127.0.0.1:18025";

interface Mail { readonly ID: string; readonly Created: string }

/** The first capture of `pattern` in the newest mail to `address` after `since`. Texts go to sms-<last4>@phone.maple.test. */
export async function latestMail(address: string, since: number, pattern: RegExp): Promise<string> {
  let found = "";
  await expect.poll(async () => {
    const list = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}&limit=5`)).json()) as { messages: Mail[] };
    for (const hit of list.messages.filter((m) => Date.parse(m.Created) >= since - 1_000)) {
      const mail = (await (await fetch(`${MAILPIT}/api/v1/message/${hit.ID}`)).json()) as { Text: string };
      found = pattern.exec(mail.Text)?.[1] ?? "";
      if (found) break;
    }
    return found;
  }, { timeout: 20_000 }).not.toBe("");
  return found;
}

export const latestCode = (address: string, since: number) => latestMail(address, since, /\b(\d{6})\b/);

/** A same-origin API call from the page, with the CSRF token and an idempotency key like the app's own client. */
export async function webCall<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  const r = await page.evaluate(async ([m, p, b]) => {
    const csrf = document.cookie.split("; ").find((c) => c.startsWith("__Host-maple_csrf="))?.split("=")[1] ?? "";
    const res = await fetch(p, {
      method: m, credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": crypto.randomUUID() },
      ...(b === null ? {} : { body: b }),
    });
    return { status: res.status, text: await res.text() };
  }, [method, path, body === undefined ? null : JSON.stringify(body)] as const);
  if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status} ${r.text}`);
  return (r.text ? JSON.parse(r.text) : undefined) as T;
}

/** Email code sign-in (or sign-up, with names). Leaves the page signed in on /sign-in. */
export async function signIn(page: Page, email: string, signUp?: { first_name: string; last_name: string }): Promise<void> {
  await page.goto("/sign-in");
  const since = Date.now();
  const { challenge_id } = await webCall<{ challenge_id: string }>(page, "POST", "/v1/auth/otp/start", { email, purpose: signUp ? "SIGN_UP" : "SIGN_IN" });
  const code = await latestCode(email, since);
  await webCall(page, "POST", "/v1/auth/otp/verify", { challenge_id, code, ...(signUp ? { sign_up: { email, ...signUp, locale: "en-CA" } } : {}) });
}
