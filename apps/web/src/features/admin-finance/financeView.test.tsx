import type { AdminFinance } from "@maple/contracts";
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { FinanceView } from "./index.ts";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/admin/finance" }));
const sums = { orders: 4, sales_cents: 10_000, fee_cents: 400, fee_returned_cents: 100, couriers_cents: 500, credits_cents: 0, left_cents: -200 };
const DATA: AdminFinance = { days: [{ day: "2027-02-10", ...sums }], total: sums, open_count: 1, open: [{ id: "0190a000-0000-7000-8000-000000000001", day: "2027-02-10", kind: "REFUND_UNMATCHED", order_id: "0190a000-0000-7000-8000-000000000002", order_code: "K7P-2QX", external_ref: "fee_1", expected_cents: 0, actual_cents: 40, found_at: "2027-02-11T05:00:00.000Z" }] };
const draw = (d: AdminFinance, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}><FinanceView initial={d} /></I18nProvider>);

it("shows the day it belongs to, a loss in red, what is left per order, and what to explain", () => {
  const out = draw(DATA);
  expect(out).toMatch(/Feb(ruary)?\.? 10/);
  expect(out).toMatch(/text-danger[^>]*>-\$2\.00|text-danger[^>]*>−\$2\.00/);
  expect(out).toContain("$0.50");
  expect(out).toContain("1 difference to explain");
  expect(out).toContain("Ours: $0.00 · Stripe: $0.40");
  expect(out).toContain('href="/admin/orders/0190a000-0000-7000-8000-000000000002"');
});

it("says so when there is nothing, in every language", () => {
  const empty: AdminFinance = { days: [], total: { ...sums, orders: 0, left_cents: 0 }, open: [], open_count: 0 };
  expect(draw(empty)).toContain("Nothing to explain");
  for (const l of ["fr-CA", "zh-Hans", "zh-Hant"] as const) expect(draw(empty, l), l).not.toMatch(/books\.[a-z]/);
});
