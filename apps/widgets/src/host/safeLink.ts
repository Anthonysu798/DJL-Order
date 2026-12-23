// Links the widgets ask the host to open come from our own tool results, but they are still checked: https only
// (http just for a local dev server), no credentials in the URL, so a bad payload cannot open javascript: or data: URLs.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isOpenableUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
}
