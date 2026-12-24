// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { fakeBridge, ok, SAMPLE_TOKEN, sampleCart, sampleCheckout, sampleQuote, toolError } from "../../samples/index.ts";
import { CartView } from "./CartView.tsx";

afterEach(cleanup);

const cartOutcome = ok(sampleCart, { "maple/cart_token": SAMPLE_TOKEN });

describe("cart", () => {
  it("shows lines and the cart subtotal, but no total before quote_order", () => {
    render(<CartView outcome={cartOutcome} bridge={fakeBridge()} />);
    expect(screen.getByText("Dan dan noodles")).toBeTruthy();
    expect(screen.getByText("Large")).toBeTruthy();
    expect(screen.queryByText("Total")).toBeNull();
    expect(screen.getByRole("button", { name: "Get total" })).toBeTruthy();
  });

  it("stepper sends set_quantity with the expected revision and token", async () => {
    const bridge = fakeBridge({ update_cart: ok({ ...sampleCart, revision: 4 }) });
    render(<CartView outcome={cartOutcome} bridge={bridge} />);
    await userEvent.click(screen.getByRole("button", { name: "Add one Dan dan noodles" }));
    await waitFor(() => expect(bridge.calls).toHaveLength(1));
    expect(bridge.calls[0]?.args).toMatchObject({
      cart_id: sampleCart.cart_id, cart_token: SAMPLE_TOKEN, expected_revision: 3,
      operations: [{ op: "set_quantity", line_id: sampleCart.lines[0]?.line_id, quantity: 3 }],
    });
  });

  it("S7: cutlery is off until ticked, goes alone, and leaves the total on show", async () => {
    const bridge = fakeBridge({ quote_order: ok(sampleQuote, { "maple/cart": sampleCart }), update_cart: ok({ ...sampleCart, cutlery: true }) });
    render(<CartView outcome={cartOutcome} bridge={bridge} />);
    await userEvent.click(screen.getByRole("button", { name: "Get total" }));
    const box = await screen.findByRole("checkbox", { name: "Include cutlery and napkins" }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    await userEvent.click(box);
    await waitFor(() => expect(box.checked).toBe(true));
    expect(bridge.calls[1]?.args).toEqual({ cart_id: sampleCart.cart_id, cart_token: SAMPLE_TOKEN, expected_revision: 3, cutlery: true });
    expect(screen.getByRole("button", { name: "Checkout · $40.67" })).toBeTruthy();
  });

  it("S3: a line says its allergens, and that part of it has no answer", () => {
    render(<CartView outcome={cartOutcome} bridge={fakeBridge()} />);
    expect(screen.getByText("Contains Sesame. For the rest, ask the restaurant")).toBeTruthy();
  });

  it("Get total → quote rows from the server → Checkout opens the link", async () => {
    const bridge = fakeBridge({ quote_order: ok(sampleQuote, { "maple/cart": sampleCart }), create_checkout_link: ok(sampleCheckout) });
    render(<CartView outcome={cartOutcome} bridge={bridge} />);
    await userEvent.click(screen.getByRole("button", { name: "Get total" }));
    expect(await screen.findByText("HST 13%")).toBeTruthy();
    expect(bridge.calls[0]?.args).toMatchObject({ fulfillment: "PICKUP", locale: "en-CA", expected_revision: 3 });
    await userEvent.click(screen.getByRole("button", { name: "Checkout · $40.67" }));
    await waitFor(() => expect(bridge.links).toEqual([sampleCheckout.checkout_url]));
    expect(bridge.calls[1]?.args).toMatchObject({ quote_id: sampleQuote.quote_id, quote_hash: sampleQuote.quote_hash, cart_token: SAMPLE_TOKEN });
    expect(screen.getByText("Not charged yet")).toBeTruthy();
  });

  it("after the cart changes, the quote is marked stale and checkout waits for a new total", async () => {
    const bridge = fakeBridge({ update_cart: ok({ ...sampleCart, revision: 5 }) });
    render(<CartView outcome={ok(sampleQuote, { "maple/cart": sampleCart })} bridge={bridge} />);
    expect(screen.getByRole("button", { name: "Checkout · $40.67" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Remove Dan dan noodles" }));
    expect(await screen.findByText("Cart changed since this total")).toBeTruthy();
    expect(screen.queryByText(/Checkout ·/)).toBeNull();
    expect(screen.getByRole("button", { name: "Get total" })).toBeTruthy();
  });

  it("REVISION_CONFLICT re-fetches the cart and shows catalog copy, never the server text or fix_hint", async () => {
    const bridge = fakeBridge({ update_cart: toolError("REVISION_CONFLICT", "Someone else changed this cart."), get_cart: ok({ ...sampleCart, revision: 7 }) });
    render(<CartView outcome={cartOutcome} bridge={bridge} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove Dan dan noodles" }));
    expect(await screen.findByText("Your cart changed in another place. Showing the latest version.")).toBeTruthy();
    expect(bridge.calls.map((c) => c.name)).toEqual(["update_cart", "get_cart"]);
  });

  it("shows reorder changes", () => {
    render(<CartView outcome={ok({ ...sampleCart, changes: [{ item: "Soup", change: "PRICE_CHANGED" }] })} bridge={fakeBridge()} />);
    expect(screen.getByText("Soup · Price changed")).toBeTruthy();
  });
});
