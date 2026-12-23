// Reads for the staff console. The API answers 404 to everyone who may not be there, signed in or not. A person who is
// simply signed out (or whose console session ended) is sent to sign in; everyone else sees the ordinary 404 page.
import type { AdminMe } from "@maple/contracts";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SESSION_COOKIE } from "../api/index.ts";
import { serverGet } from "./serverGet.ts";

async function signedOut(): Promise<boolean> {
  if (!(await cookies()).has(SESSION_COOKIE)) return true;
  const me = await serverGet<unknown>("/v1/merchant/me");
  return !me.ok && me.status === 401;
}

/** The staff member behind this page, before or after the second factor. */
export async function consoleMe(): Promise<AdminMe> {
  const me = await serverGet<AdminMe>("/v1/admin/me");
  if (me.ok) return me.data;
  if (me.status === 401 || (me.status === 404 && (await signedOut()))) redirect("/sign-in?next=/admin");
  if (me.status === 404) notFound();
  throw new Error(`admin/me failed: ${me.code}`);
}

export async function consoleGet<T>(path: `/v1/admin/${string}`): Promise<T> {
  const r = await serverGet<T>(path);
  if (r.ok) return r.data;
  if (r.status === 404 || r.status === 403 || r.status === 400) {
    const me = await consoleMe();
    if (!me.ready) redirect("/admin/verify");
    notFound();
  }
  throw new Error(`${path.split("?")[0] ?? path} failed: ${r.code}`);
}
