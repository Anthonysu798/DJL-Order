// /account/checkout/[id] — EC-061: a checkout link opened on a second device. Sign in, then back to that checkout, which
// the API opens only for the person the order belongs to.
import type { AccountView } from "@maple/contracts";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccountSignIn } from "@/features/account/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const title = localizedTitle("checkout.link.signIn");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), referrer: "no-referrer", robots: { index: false, follow: false } });

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const me = await serverGet<AccountView>("/v1/me");
  if (me.ok) redirect(`/c/${id}`);
  return <AccountSignIn next={`/c/${id}`} showDevMailbox={process.env.NODE_ENV !== "production"} />;
}
