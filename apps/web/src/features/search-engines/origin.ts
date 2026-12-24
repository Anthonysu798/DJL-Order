// The site's own public address (13 §3, PUBLIC_WEB_URL). Never taken from the request: a Host header is anyone's to write, and it
// would end up in canonical links. Without it (a laptop, a preview) pages simply carry no absolute addresses.
export function publicOrigin(value = process.env.PUBLIC_WEB_URL): URL | undefined {
  if (!value || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  return url.protocol === "https:" ? new URL(url.origin) : undefined;
}
