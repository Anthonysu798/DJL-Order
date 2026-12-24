import { publicOrigin, robotsText } from "@/features/search-engines/index.ts";

export const dynamic = "force-dynamic"; // the public address is a setting of the running server
export const GET = () => new Response(robotsText(publicOrigin()), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
