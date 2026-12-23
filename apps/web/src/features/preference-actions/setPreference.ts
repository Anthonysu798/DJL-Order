// Server actions that persist locale/theme cookies. Values are validated against fixed sets.
"use server";
import { cookies } from "next/headers";
import { isLocale } from "@maple/i18n";
import { LOCALE_COOKIE, THEME_COOKIE } from "../preferences/index.ts";

const YEAR = 60 * 60 * 24 * 365;

export async function setLocale(value: string): Promise<void> {
  if (!isLocale(value)) return;
  (await cookies()).set(LOCALE_COOKIE, value, { path: "/", maxAge: YEAR, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
}

export async function setTheme(value: string): Promise<void> {
  if (value !== "light" && value !== "dark" && value !== "system") return;
  (await cookies()).set(THEME_COOKIE, value, { path: "/", maxAge: YEAR, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
}
