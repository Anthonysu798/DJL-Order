// /account/addresses/new — add a delivery address; `?return=chat` when an assistant sent the person here (06 §7).
import type { AccountView } from "@maple/contracts";
import type { Metadata } from "next";
import { AccountSignIn, AddressEditor } from "@/features/account/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("account.addresses.add");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const fromChat = (await searchParams)["return"] === "chat";
  const me = await serverGet<AccountView>("/v1/me");
  if (!me.ok && me.status === 401) {
    return <AccountSignIn next={`/account/addresses/new${fromChat ? "?return=chat" : ""}`} showDevMailbox={process.env.NODE_ENV !== "production"} />;
  }
  if (!me.ok) throw new Error("account could not be loaded");
  return <AddressEditor fromChat={fromChat} />;
}
