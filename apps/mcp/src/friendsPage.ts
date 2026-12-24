// A group order needs the api: friends choose on a page that only it can serve, and only with its own app_system login. This
// server can't see that login, so it asks the api's /readyz, which names the switches that are on and don't work
// (apps/api/src/systemLogin.ts). No clear yes is a no: nobody gets a link that opens nothing.
import * as z from "zod/v4";

const Ready = z.object({ ok: z.literal(true), not_working: z.array(z.string()).default([]) });
const PATIENCE_MS = 2_000;

export function friendsCanJoin(apiOrigin: string | null, ask: typeof fetch = fetch): () => Promise<boolean> {
  return async () => {
    if (!apiOrigin) return false;
    try {
      const res = await ask(new URL("/readyz", apiOrigin), { signal: AbortSignal.timeout(PATIENCE_MS), redirect: "error" });
      const said = Ready.safeParse(res.ok ? await res.json() : null);
      return said.success && !said.data.not_working.includes("cart.group");
    } catch { return false; }
  };
}
