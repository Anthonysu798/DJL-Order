// Component tests rendered to static markup (react-dom/server): apps/web has no jsdom/Testing Library dependency,
// so these check what each state renders; interaction logic is covered by the reducer/model tests beside them.
import { I18nProvider, type Locale } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BoardCard } from "./BoardCard.tsx";
import { ChangesLines, ChangesPreviewPanel } from "./ChangesParts.tsx";
import { Countdown } from "./Countdown.tsx";
import { Keypad } from "./Keypad.tsx";
import { Ticket } from "./KitchenTicket.tsx";
import { KEYPAD_START, type KeypadState } from "./pickupKeypad.ts";
import { ITEM_A, testOrder } from "./testOrder.ts";

const html = (node: ReactNode, locale: Locale = "en-CA") => renderToStaticMarkup(<I18nProvider locale={locale} messages={messagesFor(locale)}>{node}</I18nProvider>);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const noop = () => undefined;
const DEADLINE = "2026-12-21T18:27:00.000Z";
const deadlineMs = Date.parse(DEADLINE);
const TZ = "America/Toronto";

describe("Countdown urgency", () => {
  it("is calm with more than a minute left", () => {
    const out = html(<Countdown deadline={DEADLINE} nowMs={deadlineMs - 125_000} code="K7P-2QX" />);
    expect(out).not.toContain("data-urgent");
    expect(text(out)).toContain("Time to accept 2:05");
    expect(out).not.toContain("text-danger");
  });
  it("turns danger and warns screen readers once inside the last 60 s", () => {
    const out = html(<Countdown deadline={DEADLINE} nowMs={deadlineMs - 42_000} code="K7P-2QX" />);
    expect(out).toContain('data-urgent="true"');
    expect(out).toContain("text-danger");
    expect(text(out)).toContain("0:42");
    expect(text(out)).toContain("Less than a minute left to accept order K7P-2QX");
  });
  it("says time is up at the deadline (words, not only colour)", () => {
    const out = text(html(<Countdown deadline={DEADLINE} nowMs={deadlineMs + 3000} code="K7P-2QX" />));
    expect(out).toContain("Time's up 0:00");
    expect(out).not.toContain("Less than a minute");
  });
});

describe("Pickup keypad states", () => {
  const props = { nowMs: Date.parse("2026-12-21T18:35:00.000Z"), timeZone: TZ, code: "K7P-2QX", onEvent: noop };
  const keypad = (state: KeypadState) => html(<Keypad state={state} {...props} />);
  const disabledDigits = (out: string) => (out.match(/<button[^>]*disabled=""[^>]*>\d<\/button>/g) ?? []).length;

  it("entry: shows the hint, enabled keys, Check code disabled until 4 digits", () => {
    const out = keypad({ ...KEYPAD_START, digits: "12" });
    expect(text(out)).toContain("Ask the customer for the 4-digit code");
    expect(out).toContain('aria-label="2 of 4 digits entered"');
    expect(disabledDigits(out)).toBe(0);
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>Check code<\/button>/);
  });
  it("wrong code: alert with tries left, keys still usable", () => {
    const out = keypad({ digits: "", phase: "wrong", attemptsLeft: 1, lockedUntil: null });
    expect(out).toContain('role="alert"');
    expect(text(out)).toContain("Code doesn't match. 1 try left");
    expect(disabledDigits(out)).toBe(0);
  });
  it("locked: says until when, every key disabled, Try again disabled until the lock passes", () => {
    const out = keypad({ digits: "", phase: "locked", attemptsLeft: 0, lockedUntil: "2026-12-21T18:40:00.000Z" });
    expect(text(out)).toContain("Too many wrong codes. Try again at 1:40 p.m.");
    expect(disabledDigits(out)).toBe(10);
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>Try again<\/button>/);
    const later = html(<Keypad {...props} nowMs={Date.parse("2026-12-21T18:41:00.000Z")} state={{ digits: "", phase: "locked", attemptsLeft: 0, lockedUntil: "2026-12-21T18:40:00.000Z" }} />);
    expect(later).not.toMatch(/<button[^>]*disabled=""[^>]*>Try again<\/button>/);
  });
  it("verified: confirms the handover and hides the check button", () => {
    const out = keypad({ ...KEYPAD_START, phase: "verified" });
    expect(text(out)).toContain("Code matches. Order K7P-2QX is handed over.");
    expect(out).not.toContain("Check code");
  });
});

describe("Accept with changes preview", () => {
  const panel = (state: Parameters<typeof ChangesPreviewPanel>[0]["state"], locale: Locale = "en-CA") =>
    text(html(<ChangesPreviewPanel state={state} onRetry={noop} onRejectInstead={noop} />, locale));

  it("shows the server's new total and reduction, formatted only", () => {
    const out = panel({ kind: "ready", preview: { new_total_cents: 1700, reduction_cents: 640, allowed: true } });
    expect(out).toContain("New total $17.00");
    expect(out).toContain("Taken off -$6.40");
    expect(panel({ kind: "ready", preview: { new_total_cents: 1700, reduction_cents: 640, allowed: true } }, "fr-CA").replace(/\s/g, " ")).toContain("17,00 $");
  });
  it("over the cap: suggests Reject instead of a total", () => {
    const out = panel({ kind: "ready", preview: { new_total_cents: 0, reduction_cents: 0, allowed: false } });
    expect(out).toContain("Too many changes. Please reject instead.");
    expect(out).toContain("Reject instead");
    expect(out).not.toContain("New total");
  });
  it("loading, nothing picked and errors each say what is happening", () => {
    expect(panel({ kind: "loading" })).toContain("Updating the total…");
    expect(panel({ kind: "none" })).toContain("Remove at least one item");
    expect(panel({ kind: "error" })).toContain("Try again");
  });
  it("steppers: remove disabled at zero kept, add-back disabled with nothing removed", () => {
    const out = html(<ChangesLines items={testOrder().items} removals={{ [ITEM_A]: 2 }} onStep={noop} />);
    expect(text(out)).toContain("Keep 0");
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Remove one Brown Sugar Boba \(L\)"/);
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Add back one Popcorn Chicken"/);
  });
});

describe("Board card", () => {
  const card = (over: Parameters<typeof testOrder>[0]) =>
    html(<BoardCard order={testOrder(over)} nowMs={deadlineMs - 90_000} timeZone={TZ} busy={false} pulse={false} onOpen={noop} onRun={noop} />);

  it("EC-029: renders the allergy flag as a labelled red banner and notes as plain text, never HTML", () => {
    const out = card({ allergy_flag: true, kitchen_note: "<b>no peanuts</b> please" });
    expect(text(out)).toContain("Allergy");
    expect(out).toContain("bg-danger-wash");
    expect(out).toContain("&lt;b&gt;no peanuts&lt;/b&gt; please");
    expect(out).not.toContain("<b>no peanuts</b>");
  });
  it("EC-029, EC-028: the paper ticket shouts the allergy and prints every note as written", () => {
    const out = text(html(<Ticket order={testOrder({ allergy_flag: true, kitchen_note: "no peanuts" })} timeZone={TZ} />));
    expect(out).toContain("!! ALLERGY NOTE: no peanuts");
    expect(out).toContain("extra spicy please");
  });
  it("S3: the ticket names an option's allergens, and says which options have no answer", () => {
    const order = testOrder({ items: testOrder({}).items.slice(0, 1).map((i) => ({ ...i, options: ["Peanut topping", "Mint", "Pearls"], option_allergens: [["PEANUTS"], [], "UNKNOWN"] })) });
    for (const out of [text(html(<Ticket order={order} timeZone={TZ} />)), text(card({ items: order.items }))]) {
      expect(out).toContain("Peanut topping: contains Peanuts");
      expect(out).toContain("Allergens not stated: Pearls");
      expect(out).not.toContain("Mint: contains");
    }
  });
  it("S7: the ticket says whether cutlery was asked for, either way", () => {
    expect(text(html(<Ticket order={testOrder({ cutlery: false })} timeZone={TZ} />))).toContain("No cutlery");
    const yes = text(html(<Ticket order={testOrder({ cutlery: true })} timeZone={TZ} />));
    expect(yes).toContain("Cutlery");
    expect(yes).not.toContain("No cutlery");
  });
  it("shows test orders, the channel and the accept actions for a new order", () => {
    const out = text(card({ test_order: true, channel: "CLAUDE" }));
    for (const s of ["Test order", "Claude", "Accept", "Accept with changes", "Reject", "Alex M.", "Paid $23.40"]) expect(out).toContain(s);
  });
  it("a cancel request (EC-163) asks staff to decide", () => {
    const out = text(card({ status: "PREPARING", version: 5, cancel_requested: true }));
    expect(out).toContain("The customer asked to cancel this order.");
    expect(out).toContain("Cancel order");
    expect(out).toContain("Keep order");
  });
  it("a ready pickup order offers the code keypad; zh-Hans uses the board's own words", () => {
    expect(text(card({ status: "READY" }))).toContain("Enter pickup code");
    const zh = text(html(<BoardCard order={testOrder({ status: "READY" })} nowMs={deadlineMs} timeZone={TZ} busy={false} pulse={false} onOpen={noop} onRun={noop} />, "zh-Hans"));
    expect(zh).toContain("输入取餐码");
  });
});

describe("Who delivers (05 §5)", () => {
  const card = (over: Parameters<typeof testOrder>[0]) =>
    text(html(<BoardCard order={testOrder({ fulfillment_type: "DELIVERY", ...over })} nowMs={deadlineMs} timeZone={TZ} busy={false} pulse={false} onOpen={noop} onRun={noop} />));
  const own: NonNullable<ReturnType<typeof testOrder>["delivery"]> = { by: "OWN_DRIVER", step: "WAITING", driver_id: null, person: null, eta: null, can_assign: true, problems: [] };
  it("own driver: assign while nobody has it, change after, close once it is out", () => {
    expect(card({ status: "READY", delivery: own })).toMatch(/No driver yet.*Assign driver/);
    expect(card({ status: "READY", delivery: { ...own, step: "ASSIGNED", person: "Sam" } })).toMatch(/Sam picks this up.*Change driver/);
    const out = card({ status: "OUT_FOR_DELIVERY", delivery: { ...own, step: "ON_THE_WAY", person: "Sam", can_assign: false, problems: ["SAFETY"] } });
    expect(out).toContain("The driver doesn't feel safe. Call them now.");
    expect(out).toContain("Close delivery");
    expect(out).not.toContain("driver yet");
  });
  it("courier: nothing to press unless no courier took it", () => {
    expect(card({ status: "READY", delivery: { ...own, by: "COURIER", can_assign: false } })).not.toContain("Assign driver");
    expect(card({ status: "READY", delivery: { ...own, by: "COURIER" } })).toMatch(/No courier took this order.*Assign driver/);
  });
  it("M11 §4.6: a courier that costs more is a manager's question, with the amount; staff read who can answer", () => {
    const order = testOrder({ fulfillment_type: "DELIVERY", status: "READY", delivery: { ...own, by: "COURIER", price_rise_cents: 250 } });
    const seenBy = (mayRefund: boolean) => text(html(<BoardCard order={order} nowMs={deadlineMs} timeZone={TZ} busy={false} pulse={false} onOpen={noop} onRun={noop} mayRefund={mayRefund} />));
    expect(seenBy(true)).toMatch(/\$2\.50 more than the order paid.*Assign driver.*Book anyway, \+\$2\.50/);
    expect(seenBy(false)).toContain("A manager can book it.");
    expect(seenBy(false)).not.toContain("Book anyway");
  });
});
