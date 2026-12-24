// A checkout and a paid order to measure, made over the local API and worker with mock payments (as test:e2e does).
import { api, checkoutLink } from "../e2e/placeOrder.ts";

const API = process.env["E2E_API_URL"] ?? "http://localhost:4000";

const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
async function until<T>(what: string, ask: () => Promise<T | null>): Promise<T> {
  const end = Date.now() + 60_000;
  for (;;) {
    const got = await ask().catch(() => null);
    if (got) return got;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await wait(500);
  }
}

/** Uses up the one-time link the way the page does, and keeps the page's cookie so every load sees the same checkout. */
export async function openCheckout(): Promise<{ id: string; cookie: string }> {
  const link = new URL(await checkoutLink());
  const id = link.pathname.split("/").at(-1) ?? "";
  const res = await fetch(`${API}/v1/checkouts/${id}/session`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: process.env["E2E_WEB_URL"] ?? "http://localhost:3000", "Idempotency-Key": `speed-${id}` }, body: JSON.stringify({ key: link.hash.replace("#k=", "") }),
  });
  if (!res.ok) throw new Error(`checkout session: ${res.status}`);
  return { id, cookie: (res.headers.getSetCookie()[0] ?? "").split(";")[0] ?? "" };
}

/** Path of a paid order's tracking page, with its secret in the fragment. */
export async function paidOrder(): Promise<string> {
  const { id, cookie } = await openCheckout();
  const as = { Cookie: cookie };
  await api("POST", `/v1/checkouts/${id}/contact`, { email: "speed@example.test", phone: null, first_name: "Wei", last_initial: "L", marketing_opt_in: false }, as);
  const { client_secret } = await api<{ client_secret: string }>("POST", `/v1/checkouts/${id}/pay`, {}, as);
  await api("POST", "/v1/dev/mock-payments/confirm", { client_secret, outcome: "authorize" });
  return until("the order", async () => {
    const r = await (await fetch(`${API}/v1/checkouts/${id}`, { headers: as })).json() as { order_id?: string | null; tracking_token?: string | null };
    return r.order_id && r.tracking_token ? `/o/${r.order_id}#t=${encodeURIComponent(r.tracking_token)}` : null;
  });
}
