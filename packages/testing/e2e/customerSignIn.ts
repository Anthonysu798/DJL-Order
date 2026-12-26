// The customer's own sign-in (07 UX-008): from an account page's gate to the code, and back to the page they wanted.
import { expect, type Page } from "@playwright/test";
import type { projectLocale } from "./a11y.ts";
import { latestCode } from "./session.ts";

/** Starts on any account page while signed out. The six digits are checked as soon as they are in. */
export async function accountSignIn(page: Page, t: ReturnType<typeof projectLocale>["t"], email: string): Promise<void> {
  await expect(page.getByRole("heading", { level: 1, name: t("gate.title") })).toBeVisible();
  await page.getByRole("link", { name: t("gate.signIn"), exact: true }).click();
  await page.waitForURL("**/account/sign-in**");
  const field = page.getByLabel(t("signin.email"), { exact: true });
  const send = page.getByRole("button", { name: t("signin.submit") });
  // Typing before React runs is lost: the button says whether the address was seen.
  await expect(async () => { await field.fill(""); await field.fill(email); await expect(send).toBeEnabled({ timeout: 1_000 }); }).toPass({ timeout: 15_000 });
  const since = Date.now();
  await send.click();
  await page.getByLabel(t("verify.codeLabel"), { exact: true }).fill(await latestCode(email, since));
  await page.waitForURL((url) => !url.pathname.endsWith("/account/sign-in"), { timeout: 20_000 });
}
