// The orders of `pnpm test:load` (run.sh starts the api and worker): the pilot's target rate (12 §6) with practice payments, while other
// people search. Fails when a paid order is missing or doubled, an invariant is broken or an answer is too slow.
import { checkInvariants } from "@maple/core";
import { request } from "node:http";
import pg from "pg";

const option = (name: string, or: number) => Number.parseInt(process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? String(or), 10);
const PER_MINUTE = option("per-minute", 50);
const SECONDS = option("seconds", 60);
const CHAOS = process.argv.includes("--chaos");
const SEARCHERS = option("searchers", 10);
const LIMITS = { search: 700, write: 800, order: 5_000 }; // ms, p95: search 700 (06), writes, and paid → on the board (13 §6.2)

const url = process.env["DATABASE_URL"] ?? "";
const PORT = Number.parseInt(process.env["LOAD_API_PORT"] ?? "", 10);
if (!PORT || !URL.canParse(url) || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Run it with `pnpm test:load`, on a local database");

const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
const took: Record<keyof typeof LIMITS, number[]> = { search: [], write: [], order: [] };
let seq = 0;
/** Only ever this computer: the host is not a setting. */
const ask = (method: string, path: string, headers: Record<string, string>, body: string | null) => new Promise<{ status: number; text: string; cookies: readonly string[] }>((done, failed) => {
  const req = request({ host: "127.0.0.1", port: PORT, method, path, headers: { ...headers, ...(body === null ? {} : { "Content-Length": Buffer.byteLength(body) }) }, timeout: 30_000 }, (res) => {
    const parts: Buffer[] = [];
    res.on("data", (d: Buffer) => parts.push(d)).on("end", () => { done({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString("utf8"), cookies: res.headers["set-cookie"] ?? [] }); }).on("error", failed);
  });
  req.on("timeout", () => req.destroy(new Error("no answer in 30 s"))).on("error", failed);
  req.end(body ?? undefined);
});
async function call<T>(kind: "search" | "write", method: string, path: string, body: unknown, headers: Record<string, string> = {}): Promise<{ data: T; cookie: string }> {
  const from = performance.now();
  const res = await ask(method, path, { "Content-Type": "application/json", Origin: "http://localhost:3000", "Idempotency-Key": `load-${process.pid}-${++seq}`, ...headers }, method === "GET" ? null : JSON.stringify(body));
  took[kind].push(performance.now() - from);
  if (res.status >= 300) throw new Error(`${method} ${path.replace(/[0-9a-f-]{36}/g, "…")} → ${res.status} ${res.text.replace(/"request_id":"\w+",/, "").slice(0, 200)}`);
  return { data: (res.status === 204 ? null : JSON.parse(res.text)) as T, cookie: (res.cookies[0] ?? "").split(";")[0] ?? "" };
}

const TEA = [{ group_key: "size", option_key: "m", quantity: 1 }, { group_key: "sugar", option_key: "s70", quantity: 1 }, { group_key: "ice", option_key: "regular", quantity: 1 }];
/** One guest from cart to paid; returns the checkout. */
async function order(db: pg.Pool): Promise<string> {
  const c = (await call<{ cart: { cart_id: string; revision: number }; cart_token: string }>("write", "POST", "/v1/carts", { store_slug: "boba-lab-king", fulfillment: "PICKUP" })).data;
  const mine = { "X-Cart-Token": c.cart_token };
  const id = c.cart.cart_id;
  const cart = (await call<{ revision: number }>("write", "PATCH", `/v1/carts/${id}`, { expected_revision: c.cart.revision, operations: [{ op: "add", item_key: "classic_milk_tea", quantity: 2, options: TEA }] }, mine)).data;
  const q = (await call<{ quote_id: string; quote_hash: string }>("write", "POST", `/v1/carts/${id}/quotes`, { expected_revision: cart.revision, fulfillment: "PICKUP" }, mine)).data;
  const link = new URL((await call<{ checkout_url: string }>("write", "POST", `/v1/carts/${id}/checkouts`, { quote_id: q.quote_id, quote_hash: q.quote_hash }, mine)).data.checkout_url);
  const checkout = link.pathname.split("/").at(-1) ?? "";
  const { cookie } = await call("write", "POST", `/v1/checkouts/${checkout}/session`, { key: link.hash.replace("#k=", "") });
  const as = { Cookie: cookie };
  await call("write", "POST", `/v1/checkouts/${checkout}/contact`, { email: `load${++seq}@example.test`, phone: null, first_name: "Wei", last_initial: "L", marketing_opt_in: false }, as);
  const pay = (await call<{ client_secret: string }>("write", "POST", `/v1/checkouts/${checkout}/pay`, {}, as)).data;
  await call("write", "POST", "/v1/dev/mock-payments/confirm", { client_secret: pay.client_secret, outcome: "authorize" });
  const paid = performance.now();
  void (async () => { // the order appears when the worker has seen the bank's answer
    while (performance.now() - paid < 120_000) {
      if ((await db.query("SELECT 1 FROM orders WHERE checkout_id = $1", [checkout])).rowCount) { took.order.push(performance.now() - paid); return; }
      await wait(100);
    }
  })();
  return checkout;
}

const p95 = (all: readonly number[]) => Math.round([...all].sort((a, b) => a - b)[Math.max(0, Math.ceil(all.length * 0.95) - 1)] ?? 0);

const db = new pg.Pool({ connectionString: url, max: 10 });
await db.query("INSERT INTO store_hours (store_id, weekday, opens_at, closes_at) SELECT s.id, d, '00:00', '00:00' FROM stores s, generate_series(1, 7) d WHERE s.slug = 'boba-lab-king' ON CONFLICT DO NOTHING");
await db.query("UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, accept_timeout_seconds = 600, version = version + 1 WHERE slug = 'boba-lab-king'");
let running = true;
try {
  const errors: string[] = [];
  const paid: string[] = [];
  const note = (e: unknown) => { errors.push(e instanceof Error ? e.message : String(e)); };
  const searching = Array.from({ length: SEARCHERS }, async () => {
    while (running) { await call("search", "POST", "/v1/search/stores", { query: "tea", location: { postal_code: "M5V 2T6" }, fulfillment: "PICKUP" }).catch(note); await wait(400); }
  });
  const all: Promise<void>[] = [];
  const total = Math.round((PER_MINUTE * SECONDS) / 60);
  for (let i = 0; i < total; i++) { all.push(order(db).then((c) => { paid.push(c); }, note)); await wait(60_000 / PER_MINUTE); }
  await Promise.all(all);
  const until = Date.now() + 130_000; // a lost event is found again by reconcile.checkouts, every two minutes
  const made = async () => (await db.query<{ n: number; d: number }>("SELECT count(*)::int AS n, count(DISTINCT checkout_id)::int AS d FROM orders WHERE checkout_id = ANY ($1::uuid[])", [paid])).rows[0] ?? { n: 0, d: 0 };
  let orders = await made();
  while (orders.d < paid.length && Date.now() < until) { await wait(500); orders = await made(); }
  running = false;
  await Promise.all(searching);
  const broken = await checkInvariants(db, new Date());
  const slow = (Object.keys(LIMITS) as (keyof typeof LIMITS)[]).filter((k) => p95(took[k]) > LIMITS[k] && !(CHAOS && k === "order"));
  console.log(`${total} orders in ${SECONDS} s with ${SEARCHERS} people searching`);
  console.log(`  paid ${paid.length} · orders ${orders.n} · errors ${errors.length} · broken invariants ${broken.length}`);
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) console.log(`  ${k.padEnd(6)} p95 ${p95(took[k])} ms (limit ${LIMITS[k]}), ${took[k].length} measured`);
  for (const e of [...new Set(errors)].slice(0, 5)) console.log(`  error: ${e}`);
  for (const b of broken) console.log(`  broken: ${b.id} ${b.description} (${b.count})`);
  const good = errors.length === 0 && paid.length === total && orders.n === paid.length && orders.d === paid.length && broken.length === 0 && slow.length === 0;
  console.log(good ? "OK" : "NOT OK");
  process.exitCode = good ? 0 : 1;
} finally {
  running = false;
  await db.end();
}
