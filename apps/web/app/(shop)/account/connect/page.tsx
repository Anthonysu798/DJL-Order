// /account/connect?external_auth_id=… — where the sign-in service sends somebody who connects ChatGPT or Claude (06 §11, the "Login URI").
// Signed out: our own sign-in first, then straight back here.
import type { AccountView } from "@maple/contracts";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ConnectAssistant, externalIdOf } from "@/features/account-connect/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("connect.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const attempt = externalIdOf((await searchParams)["external_auth_id"]);
  const me = await serverGet<AccountView>("/v1/me");
  if (!me.ok || !me.data.email_masked) redirect(`/account/sign-in?next=${encodeURIComponent(`/account/connect${attempt ? `?external_auth_id=${attempt}` : ""}`)}`);
  return <ConnectAssistant attempt={attempt} email={me.data.email_masked} />;
}
