// /invite/{code} — a friend's invitation (M11 §4.4).
import type { AccountView, GrowthOffer } from "@maple/contracts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JoinPage } from "@/features/credits/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("growth.join.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page({ params }: { readonly params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) notFound();
  const [offer, me] = await Promise.all([serverGet<GrowthOffer>("/v1/growth/offer"), serverGet<AccountView>("/v1/me")]);
  if (!offer.ok) throw new Error("the offer could not be loaded"); // error.tsx offers a retry
  return <JoinPage code={code} offer={offer.data} signedIn={me.ok} showDevMailbox={process.env.NODE_ENV !== "production"} />;
}
