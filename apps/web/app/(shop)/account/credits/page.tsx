// /account/credits — the signed-in person's own (M11 §4.4, §4.5), or the sign-in form.
import type { MyCredits } from "@maple/contracts";
import type { Metadata } from "next";
import { AccountSignIn } from "@/features/account/index.ts";
import { CreditsPage } from "@/features/credits/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("growth.credits.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page() {
  const r = await serverGet<MyCredits>("/v1/me/credits");
  if (!r.ok && r.status === 401) return <AccountSignIn next="/account/credits" showDevMailbox={process.env.NODE_ENV !== "production"} />;
  if (!r.ok) throw new Error("credits could not be loaded"); // error.tsx offers a retry
  return <CreditsPage c={r.data} />;
}
