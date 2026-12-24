// Server action that keeps the chosen language in a cookie. The value is validated against a fixed set.
"use server";
import { cookies } from "next/headers";
import { isLocale } from "@maple/i18n";
import { LOCALE_COOKIE } from "../preferences/index.ts";

const YEAR = 60 * 60 * 24 * 365;

export async function setLocale(value: string): Promise<void> {
  if (!isLocale(value)) return;
  (await cookies()).set(LOCALE_COOKIE, value, { path: "/", maxAge: YEAR, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
}
