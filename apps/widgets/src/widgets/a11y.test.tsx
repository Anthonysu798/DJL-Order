// @vitest-environment jsdom
// Axe on every widget rendered from sample results (colour contrast is checked in a real browser, not jsdom).
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { fakeBridge, ok, paidStates, sampleCart, sampleCheckout, sampleCompactMenu, sampleFullMenu, sampleOrder, sampleQuote, sampleSearch } from "../samples/index.ts";
import { CartView } from "./cart/CartView.tsx";
import { CheckoutCardView } from "./checkout-card/CheckoutCardView.tsx";
import { ItemSheet } from "./menu/ItemSheet.tsx";
import { buildMenuModel, findItem } from "./menu/menuModel.ts";
import { MenuView } from "./menu/MenuView.tsx";
import { OrderTrackerView } from "./order-tracker/OrderTrackerView.tsx";
import { RestaurantListView } from "./restaurant-list/RestaurantListView.tsx";

afterEach(cleanup);

async function violations(ui: ReactElement) {
  const { container } = render(<main>{ui}</main>);
  const r = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`);
}

const model = buildMenuModel(sampleCompactMenu, sampleFullMenu);
const danDan = findItem(model, "dan-dan");

describe("widget accessibility (axe)", () => {
  it.each([
    ["restaurant-list", <RestaurantListView data={sampleSearch} bridge={fakeBridge()} />],
    ["menu", <MenuView menu={sampleCompactMenu} fullMenu={sampleFullMenu} bridge={fakeBridge()} />],
    ["item sheet", danDan ? <ItemSheet item={danDan} groups={model.groups} busy={false} onClose={() => undefined} onAdd={() => undefined} /> : <p />],
    ["cart", <CartView outcome={ok(sampleQuote, { "maple/cart": sampleCart })} bridge={fakeBridge()} />],
    ["checkout-card", <CheckoutCardView data={sampleCheckout} bridge={fakeBridge()} />],
    ["order-tracker", <OrderTrackerView outcome={ok(sampleOrder)} bridge={fakeBridge()} timeZone={undefined} />],
  ])("%s has no violations", async (_name, ui) => {
    expect(await violations(ui)).toEqual([]);
  });

  it.each(Object.entries(paidStates))("paying in the chat, %s: no violations", async (_name, state) => {
    const { container } = render(<main><CartView outcome={state.outcome} bridge={state.bridge()} /></main>);
    if (state.tap) {
      fireEvent.click(screen.getByRole("button", { name: /^Pay/ }));
      await waitFor(() => expect(container.querySelector(".w-pay__say:not(:empty), .w-placed")).toBeTruthy());
    }
    const r = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
});
