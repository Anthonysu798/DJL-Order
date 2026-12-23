// /offline — kept on the device by public/sw.js and shown when a page can't be reached.
import { offlinePage } from "@/features/installable/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";

export async function GET(): Promise<Response> {
  const { locale } = await readPreferences();
  return new Response(offlinePage(locale), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
