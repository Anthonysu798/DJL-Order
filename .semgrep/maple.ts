// Tests for maple.yml. "ruleid" lines must be caught and "ok" lines must not. This file is never built or run.
/* eslint-disable no-restricted-globals, no-restricted-syntax -- the bad examples are the point */
declare const row: { total_cents: string; price: string; captured_cents?: string }, order: { totalCents: bigint; feeText: string };
declare const url: string, key: string, email: string, id: string, qty: number, log: { info(o: object, m: string): void };
declare const lines: { cents: bigint }[], params: URLSearchParams;

// ruleid: maple-no-float-money
parseFloat(row.price);
// ruleid: maple-no-float-money
Number.parseFloat(row.total_cents);
// ruleid: maple-no-float-money
(order as unknown as { total: number }).total.toFixed(2);

// ruleid: maple-number-on-money
Number(row.price);
// ruleid: maple-number-on-money
Number(params.get("amount"));
// ruleid: maple-number-on-money
const wrong = { total: Number(order.feeText) };
// ok: maple-number-on-money
Number(order.totalCents);
// ok: maple-number-on-money
const right = { total_cents: Number(lines.reduce((total, line) => total + line.cents, 0n)) };
// ruleid: maple-number-on-money
const mixed = { fee_cents: Number(order.totalCents), total: Number(row.price) };
// ok: maple-number-on-money
const none = { captured_cents: Number(row.captured_cents ?? 0) };

// ruleid: maple-no-money-math-on-number
const taxed = { tax_cents: Number(row.total_cents) * 0.13 };
// ruleid: maple-no-money-math-on-number
const half = Number(order.totalCents) / 2;
// ruleid: maple-no-money-math-on-number
const sum = 100 + Number(row.total_cents);
// ok: maple-no-money-math-on-number
const twice = Number(qty) * 2;

// ruleid: maple-checkout-key-in-query
const leaked = `https://example.test/c/${id}?k=${key}`;
// ruleid: maple-checkout-key-in-query
const alsoLeaked = `https://example.test/c/${id}?a=1&k=${key}`;
// ok: maple-checkout-key-in-query
const fine = `https://example.test/c/${id}#k=${key}`;
// ok: maple-checkout-key-in-query
const alsoFine = `#x=1&k=${key}`;

// ruleid: maple-pii-in-logs
log.info({ email: email }, "sent");
// ok: maple-pii-in-logs
log.info({ order_id: id }, "sent");

// ruleid: maple-ssrf-dynamic-fetch
await fetch(url);
// ruleid: maple-ssrf-dynamic-fetch
await fetch(`${url}/v1/x`, { method: "POST" });
// ok: maple-ssrf-dynamic-fetch
await fetch("https://example.test/health");

// ruleid: maple-no-insecure-random
const code = Math.random();
// ok: maple-no-insecure-random
const token = crypto.randomUUID();
export { alsoFine, alsoLeaked, code, fine, half, leaked, mixed, none, right, sum, taxed, token, twice, wrong };
