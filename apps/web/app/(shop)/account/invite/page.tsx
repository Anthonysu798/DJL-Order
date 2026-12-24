// /account/invite — the signed-in person's own (M11 §4.4, §4.5), or the sign-in form.
import type { MyInvite } from "@maple/contracts";
import type { Metadata } from "next";
import { AccountSignIn } from "@/features/account/index.ts";
import { InvitePage } from "@/features/credits/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("growth.invite.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page() {
  const r = await serverGet<MyInvite>("/v1/me/invite");
  if (!r.ok && r.status === 401) return <AccountSignIn next="/account/invite" showDevMailbox={process.env.NODE_ENV !== "production"} />;
  if (!r.ok) throw new Error("invite could not be loaded"); // error.tsx offers a retry
  return <InvitePage first={r.data} />;
}
