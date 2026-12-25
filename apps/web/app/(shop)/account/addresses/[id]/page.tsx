// /account/addresses/[id] — change one saved address, under the saved list. Someone else's id is simply not in the person's own list: 404.
import type { AccountAddresses } from "@maple/contracts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccountSignIn, AddressEditor } from "@/features/account/index.ts";
import { SettingsFrame } from "@/features/account-settings/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const title = localizedTitle("account.addresses.editTitle");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const mine = await serverGet<AccountAddresses>("/v1/me/addresses");
  if (!mine.ok && mine.status === 401) return <AccountSignIn next={`/account/addresses/${id}`} showDevMailbox={process.env.NODE_ENV !== "production"} />;
  if (!mine.ok) throw new Error("address could not be loaded"); // error.tsx offers a retry
  const address = mine.data.addresses.find((a) => a.address_id === id);
  if (!address) notFound();
  return <SettingsFrame current="addresses"><AddressEditor address={address} saved={mine.data.addresses} /></SettingsFrame>;
}
