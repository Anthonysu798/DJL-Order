// Puts public/quick-open.js at the top of the page. Only when a browser loads the page as a document: moving here inside
// the app already has React running, which opens the page itself. Not async on purpose: it has to run before React.
import { headers } from "next/headers";

export async function QuickOpen() {
  return (await headers()).get("sec-fetch-dest") === "document" ? <script src="/quick-open.js" /> : null;
}
