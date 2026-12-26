// /account/sign-in — customers sign in or make an account with a code sent by email; `?next=` says where to go after.
// Outside the (shop) group on purpose: this page has no side rail (the split page is its own frame).
import type { AccountView } from "@maple/contracts";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/features/api/index.ts";
import { CustomerSignIn, safeNext } from "@/features/customer-sign-in/index.ts";
import { localizedTitle, readPreferences } from "@/features/preferences/index.ts";
import { baseOf } from "@/features/search-engines/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

const title = localizedTitle("signin.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false, follow: false } });

/** Somebody who is signed in already has nothing to do here. No session cookie costs no call. */
async function signedIn(): Promise<boolean> {
  if (!(await cookies()).has(SESSION_COOKIE)) return false;
  const me = await serverGet<AccountView>("/v1/me", { timeoutMs: 2500 }).catch(() => null);
  return me?.ok === true;
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ locale, prefixed }, params, known] = await Promise.all([readPreferences(), searchParams, signedIn()]);
  const next = safeNext(params["next"]); // never another site or another area (open redirect)
  if (known) redirect(next);
  return <CustomerSignIn next={next} base={baseOf(locale, prefixed)} showDevMailbox={process.env.NODE_ENV !== "production"} />;
}
