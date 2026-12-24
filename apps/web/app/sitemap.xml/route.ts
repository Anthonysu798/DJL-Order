import { publicOrigin, sitemapXml } from "@/features/search-engines/index.ts";

export const dynamic = "force-dynamic"; // the public address is a setting of the running server
export const GET = () => new Response(sitemapXml(publicOrigin()), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
