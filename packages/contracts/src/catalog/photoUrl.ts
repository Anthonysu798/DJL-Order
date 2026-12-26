// Which photo addresses may reach a browser (specs/13 OPS-D05 `img.<domain>`; 10 SEC-072). A photo address typed by a
// restaurant or sent by a POS is data (AGENTS §5): only a plain https address on one of our own photo hosts, or the path
// of a dish photo uploaded to us (02 §5.1a, CAT-016), is passed on; everything else is null. No `URL` here: contracts has no DOM or Node types, and one strict pattern is the whole rule.
import { isMenuImagePath } from "./menuImage.ts";

const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
// https, a host, then a path. No user or password, port, query or fragment; no spaces, backslashes or control characters.
const PHOTO = /^https:\/\/([A-Za-z0-9.-]{1,253})(\/[A-Za-z0-9._~%!$&'()*+,;=:@/-]*)?$/;
const MAX_LENGTH = 2_048;

/** Hosts from a comma separated list (the PHOTO_HOSTS setting). Exact names only: no wildcard, port, IP address or `localhost`. */
export function photoHostsFrom(value: string | null | undefined): string[] {
  const names = (value ?? "").split(",").map((h) => h.trim().toLowerCase()).filter((h) => h.length <= 253 && HOST.test(h));
  return [...new Set(names)];
}

/** The address when it is our own upload, or https on one of `hosts` (host in lower case); otherwise null. */
export function publicPhotoUrl(url: string | null | undefined, hosts: readonly string[]): string | null {
  if (typeof url !== "string" || url.length > MAX_LENGTH) return null;
  if (isMenuImagePath(url)) return url;
  const parts = PHOTO.exec(url);
  const host = parts?.[1]?.toLowerCase();
  if (!host || !hosts.includes(host)) return null;
  return `https://${host}${parts?.[2] ?? "/"}`;
}
