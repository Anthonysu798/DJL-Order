// /account/addresses/new — add a delivery address, under the saved list; `?return=chat` when an assistant sent the person here (06 §7).
import type { AccountAddresses } from "@maple/contracts";
import type { Metadata } from "next";
import { AccountSignIn, AddressEditor } from "@/features/account/index.ts";
import { SettingsFrame } from "@/features/account-settings/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("places.add");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const fromChat = (await searchParams)["return"] === "chat";
  const mine = await serverGet<AccountAddresses>("/v1/me/addresses");
  if (!mine.ok && mine.status === 401) {
    return <AccountSignIn next={`/account/addresses/new${fromChat ? "?return=chat" : ""}`} showDevMailbox={process.env.NODE_ENV !== "production"} />;
  }
  if (!mine.ok) throw new Error("addresses could not be loaded"); // error.tsx offers a retry
  return <SettingsFrame current="addresses"><AddressEditor fromChat={fromChat} saved={mine.data.addresses} /></SettingsFrame>;
}
