// /account/payment-methods — cards kept for paying from a chat (07 §8.4), a page of the account settings. Emails about cards link here.
import type { SavedCards } from "@maple/contracts";
import type { Metadata } from "next";
import { AccountSignIn } from "@/features/account/index.ts";
import { SettingsFrame } from "@/features/account-settings/index.ts";
import { PaymentMethodsPage } from "@/features/payment-methods/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("cards.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page() {
  const cards = await serverGet<SavedCards>("/v1/me/cards");
  if (!cards.ok && cards.status === 401) return <AccountSignIn next="/account/payment-methods" showDevMailbox={process.env.NODE_ENV !== "production"} />;
  if (!cards.ok) throw new Error("cards could not be loaded"); // error.tsx offers a retry
  return <SettingsFrame current="payment"><PaymentMethodsPage first={cards.data} /></SettingsFrame>;
}
