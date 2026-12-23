// Five jobs. 1) The staff console answers only on ADMIN_HOST (09 §1): elsewhere /admin and /v1/admin are an
// ordinary 404. Only a development server may leave it empty.
// 2) Locale URL prefixes (07 §8): /en, /fr, /zh, /zh-hant (any case) in front of any page. The prefix is stripped by an
// internal rewrite (the address bar keeps it, so links shared by an agent stay in the chat's language) and remembered in
// the locale cookie so later navigation stays in that language. The locale header is always rebuilt here, so a client
// cannot inject it. Never redirects, so no user-controlled Location header (no open redirect).
// 3) A nonce-based Content-Security-Policy for every page (SEC-072). 4) The page's area, so customer pages load only the
// messages they use. 5) Calls to the api carry the visitor's address, with proof that it comes from us.
import { localeFromPrefix } from "@maple/i18n/locale";
import { NextResponse, type NextRequest } from "next/server";
import { newNonce, pageCsp } from "./src/features/page-security/index.ts";
import { AREA_HEADER, areaOf } from "./src/features/preferences/areas.ts";
import { EDGE_HEADER, VISITOR_HEADER, visitorHeaders } from "./src/features/visitor-address/index.ts";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE_S, LOCALE_HEADER } from "./src/features/preferences/cookieNames.ts";

/** Compared with the Host header, which the platform's router sets from the address the visitor used. */
function consoleElsewhere(request: NextRequest, path: string): boolean {
  const host = process.env.ADMIN_HOST;
  if (!host && process.env.NODE_ENV === "development") return false;
  let plain = path;
  try {
    plain = decodeURIComponent(path); // "/%61dmin" is the same page
  } catch { /* malformed escapes never match a page */ }
  return /^\/+(v1\/+)?admin(\/|$)/i.test(plain) && (!host || request.headers.get("host")?.toLowerCase() !== host.toLowerCase());
}
const absent = (request: NextRequest, headers: Headers) => NextResponse.rewrite(new URL("/not-here", request.url), { request: { headers } });

function route(request: NextRequest, headers: Headers): NextResponse {
  const path = request.nextUrl.pathname;
  const segments = path.split("/");
  const locale = localeFromPrefix(segments[1]);
  if (!locale) {
    headers.set(AREA_HEADER, areaOf(path));
    return consoleElsewhere(request, path) ? absent(request, headers) : NextResponse.next({ request: { headers } });
  }
  headers.set(LOCALE_HEADER, locale);
  const url = request.nextUrl.clone();
  // "/zh//evil.example" must stay a path on this origin: collapse leading slashes after the prefix.
  url.pathname = `/${segments.slice(2).join("/").replace(/^\/+/, "")}`;
  headers.set(AREA_HEADER, areaOf(url.pathname));
  if (consoleElsewhere(request, url.pathname)) return absent(request, headers);
  const response = NextResponse.rewrite(url, { request: { headers } });
  if (request.cookies.get(LOCALE_COOKIE)?.value !== locale) {
    response.cookies.set(LOCALE_COOKIE, locale, {
      path: "/", maxAge: LOCALE_COOKIE_MAX_AGE_S, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production",
    });
  }
  return response;
}

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  if (/^\/+v1\//i.test(request.nextUrl.pathname)) {
    if (consoleElsewhere(request, request.nextUrl.pathname)) return new NextResponse(null, { status: 404 });
    for (const name of [VISITOR_HEADER, EDGE_HEADER]) headers.delete(name);
    for (const [name, value] of Object.entries(visitorHeaders(request.headers))) headers.set(name, value);
    return NextResponse.next({ request: { headers } });
  }
  headers.delete(LOCALE_HEADER);
  const csp = pageCsp(newNonce(), process.env.NODE_ENV === "development");
  headers.set("content-security-policy", csp); // Next.js reads the nonce from here and puts it on its own scripts
  const response = route(request, headers);
  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  // Pages and calls to the api. Not Next internals or files with an extension.
  matcher: ["/((?!_next/|v1/|.*\\.[A-Za-z0-9]+$).*)", "/v1/:path*"],
};
